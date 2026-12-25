import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Prisma } from '@prisma/client';
import prisma from '../../db/prisma';
import { decryptValue, decryptWithAad } from '../../crypto/envelope';
import { getOrCreateProjectDek } from '../../crypto/project-dek';
import { writeAuditLogTransactional } from '../../middleware/audit';
import type { AuthRequest } from '../../middleware/auth';
import { integrationTokenAad } from './credentials';
import { ProviderSyncError, PROVIDER_TIMEOUT_MS } from './providerHttp';
import { pushToRender } from './render';
import { pushToVercel } from './vercel';

const LEASE_MS = 90_000;
const pending = new Map<string, { actorId: string | undefined; work: Promise<void> }>();

export class IntegrationSyncBusy extends Error {}

export function integrationAuditActor(actor: AuthRequest | string) {
  return typeof actor === 'string'
    ? { user: { id: actor }, headers: {} }
    : { user: actor.user, headers: {}, socket: actor.socket };
}

export function availableIntegrationLease(): Prisma.PlatformIntegrationWhereInput {
  return { OR: [{ syncLeaseUntil: null }, { syncLeaseUntil: { lte: new Date() } }] };
}

interface SyncResult {
  status: 'SYNCED' | 'ERROR';
  syncedCount: number;
  lastSyncedAt: Date | null;
}

export async function runIntegrationSync(
  id: string,
  actor: AuthRequest | string,
  scopedProjectId?: string,
  automatic = false,
): Promise<SyncResult | null> {
  const scope = { id, ...(scopedProjectId ? { projectId: scopedProjectId } : {}) };
  const where = { ...scope, ...(automatic ? { autoSync: true } : {}) };
  const syncLeaseId = randomUUID();
  const waitUntil = Date.now() + LEASE_MS;
  let leaseUntil: Date;
  for (;;) {
    leaseUntil = new Date(Date.now() + LEASE_MS);
    const claim = await prisma.platformIntegration.updateMany({
      where: { ...where, ...availableIntegrationLease() },
      data: { syncLeaseId, syncLeaseUntil: leaseUntil },
    });
    if (claim.count) break;
    if (!(await prisma.platformIntegration.findFirst({ where, select: { id: true } }))) return null;
    if (!automatic || Date.now() >= waitUntil) throw new IntegrationSyncBusy();
    await sleep(500);
  }

  const leased = { ...scope, syncLeaseId };
  const release = { syncLeaseId: null, syncLeaseUntil: null };
  let managedKeys: Set<string> | undefined;
  let lastSyncedAt: Date | null = null;
  let syncError = 'Integration sync failed.';
  try {
    const integration = await prisma.platformIntegration.findFirst({ where: leased });
    if (!integration) return null;
    lastSyncedAt = integration.lastSyncedAt;
    const keys = managedKeys = new Set(integration.managedKeys);
    const { projectId, environmentId, provider } = integration;
    const secrets = await prisma.secret.findMany({
      where: { environmentId, deletedAt: null },
      select: {
        id: true,
        key: true,
        versions: { orderBy: { version: 'desc' }, take: 1 },
      },
    });

    const auditActor = integrationAuditActor(actor);
    const auditResource = { resourceType: 'INTEGRATION', resourceId: id, projectId, environmentId };
    syncError = 'Integration sync audit failed.';
    await writeAuditLogTransactional(auditActor, {
      ...auditResource,
      action: 'INTEGRATION_SYNC_STARTED',
      metadata: { provider, keyCount: secrets.length, automatic },
    });

    syncError = 'Integration credentials or secrets could not be decrypted.';
    const dek = await getOrCreateProjectDek(projectId);
    const values = new Map<string, string>();
    let token: string;
    try {
      const aad = integrationTokenAad(integration);
      if (aad.toString('base64') !== integration.tokenAad) throw new Error('Invalid integration context');
      token = decryptWithAad(dek, {
        ciphertext: integration.encryptedToken,
        nonce: integration.tokenNonce,
        authTag: integration.tokenAuthTag,
      }, aad);
      for (const secret of secrets) {
        const version = secret.versions[0];
        if (!version) throw new Error('Active secret has no version');
        const { ciphertext, nonce, authTag } = version;
        values.set(secret.key, decryptValue(dek, { ciphertext, nonce, authTag }, {
          projectId, environmentId, secretId: secret.id, key: secret.key, version: version.version,
        }));
      }
    } finally {
      dek.fill(0);
    }

    syncError = 'Provider sync failed.';
    const remaining = leaseUntil.getTime() - Date.now() - 5000;
    if (remaining <= 0 || !(await prisma.platformIntegration.findFirst({ where: leased, select: { id: true } }))) {
      throw new Error('Sync lease expired');
    }
    const signal = AbortSignal.timeout(Math.min(PROVIDER_TIMEOUT_MS, remaining));
    const { externalProjectId, externalTeamId, externalTargets, pruneMissing } = integration;
    const config = { externalProjectId, pruneMissing, token };
    if (provider === 'vercel') {
      await pushToVercel({ ...config, integrationId: id, externalTeamId, externalTargets }, values, signal);
    } else {
      await pushToRender(config, values, keys, signal);
    }

    syncError = 'Integration sync status could not be saved.';
    const syncedAt = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.platformIntegration.updateMany({
        where: leased,
        data: {
          ...release,
          managedKeys: [...keys].sort(),
          lastSyncedAt: syncedAt,
          lastSyncStatus: 'SYNCED',
          lastSyncError: null,
        },
      });
      if (!result.count) return false;
      await writeAuditLogTransactional(auditActor, {
        ...auditResource,
        action: 'INTEGRATION_SYNCED',
        metadata: { provider, keyCount: values.size, automatic },
      }, tx);
      return true;
    });
    return updated ? { status: 'SYNCED', syncedCount: values.size, lastSyncedAt: syncedAt } : null;
  } catch (err) {
    const result = await prisma.platformIntegration.updateMany({
      where: leased,
      data: {
        ...release,
        managedKeys: managedKeys && [...managedKeys].sort(),
        lastSyncStatus: 'ERROR',
        lastSyncError: err instanceof ProviderSyncError ? err.message : syncError,
      },
    });
    return result.count ? { status: 'ERROR', syncedCount: 0, lastSyncedAt } : null;
  }
}

function scheduleIntegration(id: string, projectId: string, actorId: string): Promise<void> {
  const existing = pending.get(id);
  if (existing) {
    existing.actorId = actorId;
    return existing.work;
  }

  const queue: { actorId: string | undefined; work: Promise<void> } = {
    actorId,
    work: Promise.resolve().then(async () => {
      try {
        while (queue.actorId) {
          const actor = queue.actorId;
          queue.actorId = undefined;
          try {
            await runIntegrationSync(id, actor, projectId, true);
          } catch {
            console.error('[integrations] Background sync could not finish.');
          }
        }
      } finally {
        pending.delete(id);
      }
    }),
  };
  pending.set(id, queue);
  return queue.work;
}

export async function triggerAutoSyncForEnvironment(projectId: string, environmentId: string, actorId: string): Promise<void> {
  try {
    const integrations = await prisma.platformIntegration.findMany({
      where: { projectId, environmentId, autoSync: true },
      select: { id: true },
    });
    await Promise.all(integrations.map(({ id }) => scheduleIntegration(id, projectId, actorId)));
  } catch {
    console.error('[integrations] Background sync could not be scheduled.');
  }
}
