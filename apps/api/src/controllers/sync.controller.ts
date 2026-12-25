/**
 * Sync controller — bulk push/pull for CLI operations.
 *
 * POST /sync/push — CLI pushes a batch of key/value pairs.
 *   Server computes the diff server-side (added, changed, unchanged).
 *   Response includes the diff so CLI can render the preview.
 *
 * POST /sync/pull — CLI pulls all secrets for an environment.
 *   v1: Returns decrypted plaintext over TLS (server-side decrypt).
 *   Both endpoints require CLI token (enforced at route layer).
 *
 * AUDIT LOGGED: every key accessed or mutated — never the values.
 */
import crypto from 'node:crypto';
import { Response } from 'express';
import { z } from 'zod';
import prisma from '../db/prisma';
import { AuthRequest } from '../middleware/auth';
import { writeAuditLog, writeAuditLogTransactional } from '../middleware/audit';
import {
  getProjectMembership,
  getProjectIdFromEnvironment,
  ROLES_THAT_CAN_WRITE,
  canAccessEnvironmentSecrets,
} from '../middleware/rbac';
import { getActiveKekVersion } from '../crypto/kek';
import { encryptValue, decryptValue } from '../crypto/envelope';
import { getOrCreateProjectDek } from '../crypto/project-dek';
import { triggerAutoSyncForEnvironment } from '../services/integrations/syncRunner';

const PushSchema = z.object({
  environmentId: z.string().uuid(),
  secrets: z.array(z.object({
    key: z.string().min(1).max(256).regex(/^[A-Z0-9_]+$/),
    value: z.string().max(65536),
  })),
  prune: z.boolean().optional(),
  dryRun: z.boolean().optional(),
  expectedRevision: z.string().optional(),
});

const PullSchema = z.object({
  environmentId: z.string().uuid().optional(),
});

async function getOrCreateDek(projectId: string): Promise<Buffer> {
  return getOrCreateProjectDek(projectId);
}

// ─── POST /sync/push ──────────────────────────────────────────────────────

export const syncPush = async (req: AuthRequest, res: Response) => {
  if (req.user?.tokenType !== 'cli') {
    return res.status(403).json({ error: 'CLI token required to push secrets' });
  }

  const parsed = PushSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });

  const { environmentId, secrets, prune, dryRun, expectedRevision } = parsed.data;

  const access = await canAccessEnvironmentSecrets(req.user!.id, environmentId, 'write');
  if (!access.projectId) return res.status(404).json({ error: 'Environment not found' });
  if (!access.allowed) {
    return res.status(403).json({ error: access.reason ?? 'Insufficient permissions' });
  }
  const projectId = access.projectId;

  const activeKek = getActiveKekVersion();
  const dek = await getOrCreateDek(projectId);
  try {
    // Load existing secrets for diff computation
    const existing = await prisma.secret.findMany({
      where: { environmentId },
      select: {
        id: true,
        key: true,
        deletedAt: true,
        versions: {
          orderBy: { version: 'desc' },
          take: 1,
          select: { version: true, ciphertext: true, nonce: true, authTag: true },
        },
      },
    });
    const existingMap = new Map(existing.map((s) => [s.key, s]));

    const diff: { key: string; status: 'added' | 'changed' | 'unchanged' | 'removed' }[] = [];
    const results: { key: string; version: number; status: string }[] = [];
    const incomingKeySet = new Set(secrets.map((s) => s.key));

    const newSecretRows: {
      id: string;
      environmentId: string;
      key: string;
      createdById: string;
      updatedById: string;
    }[] = [];
    const newVersionRows: {
      secretId: string;
      version: number;
      ciphertext: string;
      nonce: string;
      authTag: string;
      aad: string | null | undefined;
      kekVersion: string;
      createdById: string;
    }[] = [];
    const changedUpdates: {
      secretId: string;
      nextVersion: number;
      ciphertext: string;
      nonce: string;
      authTag: string;
      aad: string | null | undefined;
    }[] = [];
    const activeVersionByKey = new Map<string, number>();
    for (const s of existing) {
      if (s.deletedAt === null) {
        activeVersionByKey.set(s.key, s.versions[0]?.version ?? 0);
      }
    }

    let currentTotalVersions = 0;
    for (const v of activeVersionByKey.values()) currentTotalVersions += v;
    const currentRevision = `${activeVersionByKey.size}.${currentTotalVersions}`;

    if (expectedRevision !== undefined && expectedRevision !== currentRevision) {
      return res.status(409).json({
        error: 'Vault changed since your last pull. Run `cloak-env diff` or `pull` first',
        revision: currentRevision,
      });
    }

    for (const { key, value } of secrets) {
      const existingSecret = existingMap.get(key);

      if (!existingSecret) {
        const secretId = crypto.randomUUID();
        const encrypted = encryptValue(dek, value, {
          projectId,
          environmentId,
          secretId,
          key,
          version: 1,
        });
        newSecretRows.push({
          id: secretId,
          environmentId,
          key,
          createdById: req.user!.id,
          updatedById: req.user!.id,
        });
        newVersionRows.push({
          secretId,
          version: 1,
          ciphertext: encrypted.ciphertext,
          nonce: encrypted.nonce,
          authTag: encrypted.authTag,
          aad: encrypted.aad,
          kekVersion: activeKek,
          createdById: req.user!.id,
        });
        activeVersionByKey.set(key, 1);
        diff.push({ key, status: 'added' });
        results.push({ key, version: 1, status: 'added' });
      } else {
        const wasDeleted = existingSecret.deletedAt !== null;
        const latestVersion = existingSecret.versions[0];
        if (latestVersion && !wasDeleted) {
          try {
            const currentValue = decryptValue(
              dek,
              {
                ciphertext: latestVersion.ciphertext,
                nonce: latestVersion.nonce,
                authTag: latestVersion.authTag,
              },
              {
                projectId,
                environmentId,
                secretId: existingSecret.id,
                key: existingSecret.key,
                version: latestVersion.version,
              }
            );
            if (currentValue === value) {
              diff.push({ key, status: 'unchanged' });
              continue;
            }
          } catch {
            // If decryption fails, treat as changed
          }
        }

        const nextVersion = (latestVersion?.version ?? 0) + 1;
        const encrypted = encryptValue(dek, value, {
          projectId,
          environmentId,
          secretId: existingSecret.id,
          key,
          version: nextVersion,
        });
        changedUpdates.push({
          secretId: existingSecret.id,
          nextVersion,
          ciphertext: encrypted.ciphertext,
          nonce: encrypted.nonce,
          authTag: encrypted.authTag,
          aad: encrypted.aad,
        });
        activeVersionByKey.set(key, nextVersion);
        diff.push({ key, status: wasDeleted ? 'added' : 'changed' });
        results.push({ key, version: nextVersion, status: wasDeleted ? 'added' : 'changed' });
      }
    }

    const pruneIds: string[] = [];
    if (prune) {
      for (const secret of existing) {
        if (secret.deletedAt === null && !incomingKeySet.has(secret.key)) {
          pruneIds.push(secret.id);
          activeVersionByKey.delete(secret.key);
          diff.push({ key: secret.key, status: 'removed' });
          results.push({ key: secret.key, version: secret.versions[0]?.version ?? 1, status: 'pruned' });
        }
      }
    }

    if (dryRun) {
      return res.json({ diff, results: [], revision: currentRevision, dryRun: true });
    }

    await prisma.$transaction(
      async (tx) => {
        if (newSecretRows.length > 0) {
          await tx.secret.createMany({ data: newSecretRows });
          await tx.secretVersion.createMany({ data: newVersionRows });
        }

        for (const ch of changedUpdates) {
          await tx.secretVersion.create({
            data: {
              secretId: ch.secretId,
              version: ch.nextVersion,
              ciphertext: ch.ciphertext,
              nonce: ch.nonce,
              authTag: ch.authTag,
              aad: ch.aad,
              kekVersion: activeKek,
              createdById: req.user!.id,
            },
          });
          await tx.secret.update({
            where: { id: ch.secretId },
            data: { updatedAt: new Date(), updatedById: req.user!.id, deletedAt: null },
          });
        }

        if (pruneIds.length > 0) {
          await tx.secret.updateMany({
            where: { id: { in: pruneIds } },
            data: { deletedAt: new Date(), updatedById: req.user!.id },
          });
        }

        const changed = diff.filter((d) => d.status !== 'unchanged');
        if (changed.length > 0) {
          await writeAuditLogTransactional(
            req,
            {
              action: 'SYNC_PUSH',
              resourceType: 'ENVIRONMENT',
              resourceId: environmentId,
              projectId,
              environmentId,
              metadata: {
                added: diff.filter((d) => d.status === 'added').length,
                changed: diff.filter((d) => d.status === 'changed').length,
                removed: diff.filter((d) => d.status === 'removed').length,
                unchanged: diff.filter((d) => d.status === 'unchanged').length,
                keys: changed.map((d) => d.key),
              },
            },
            tx
          );
        }
      },
      { maxWait: 10000, timeout: 30000 }
    );

    let totalVersions = 0;
    for (const v of activeVersionByKey.values()) totalVersions += v;
    const revision = `${activeVersionByKey.size}.${totalVersions}`;

    if (diff.some(({ status }) => status !== 'unchanged')) {
      void triggerAutoSyncForEnvironment(projectId, environmentId, req.user!.id);
    }
    return res.json({ diff, results, revision });
  } finally {
    dek.fill(0);
  }
};

// ─── POST /sync/pull ──────────────────────────────────────────────────────

export const syncPull = async (req: AuthRequest, res: Response) => {
  const parsed = PullSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });

  const environmentId = parsed.data.environmentId || req.user?.serviceEnvId;
  if (!environmentId) return res.status(400).json({ error: 'environmentId required' });

  let projectId: string;
  if (req.user?.tokenType === 'service') {
    const resolved = await getProjectIdFromEnvironment(environmentId);
    if (!resolved) return res.status(404).json({ error: 'Environment not found' });
    projectId = resolved;
    if (req.user.serviceEnvId && req.user.serviceEnvId !== environmentId) {
      return res.status(403).json({ error: 'Service token is not scoped to this environment' });
    }
    if (req.user.serviceProjectId && req.user.serviceProjectId !== projectId) {
      return res.status(403).json({ error: 'Service token is not scoped to this project' });
    }
  } else {
    const access = await canAccessEnvironmentSecrets(req.user!.id, environmentId, 'read_values');
    if (!access.projectId) return res.status(404).json({ error: 'Environment not found' });
    if (!access.allowed) {
      return res.status(403).json({ error: access.reason ?? 'Access denied' });
    }
    projectId = access.projectId;
  }

  const secrets = await prisma.secret.findMany({
    where: { environmentId, deletedAt: null },
    select: {
      id: true,
      key: true,
      versions: {
        orderBy: { version: 'desc' },
        take: 1,
        select: { version: true, ciphertext: true, nonce: true, authTag: true, aad: true },
      },
    },
    orderBy: { key: 'asc' },
  });

  // P0.2 / SEC-A02: Fail-closed audit write happens BEFORE decryption
  try {
    await writeAuditLogTransactional(req, {
      action: 'SYNC_PULL',
      resourceType: 'ENVIRONMENT',
      resourceId: environmentId,
      projectId,
      environmentId,
      metadata: { keyCount: secrets.length }, // count only — never keys/values
    });
  } catch (err: any) {
    console.error('[sync] Audit write failed before decryption:', err?.message);
    return res.status(500).json({ error: 'Audit failure — secrets not revealed' });
  }

  const dek = await getOrCreateDek(projectId);
  try {
    const decrypted: Record<string, string> = {};
    for (const secret of secrets) {
      const v = secret.versions[0];
      if (!v) continue;
      decrypted[secret.key] = decryptValue(dek, {
        ciphertext: v.ciphertext,
        nonce: v.nonce,
        authTag: v.authTag,
        aad: v.aad ?? undefined
      }, {
        projectId,
        environmentId: environmentId,
        secretId: secret.id,
        key: secret.key,
        version: v.version
      });
    }

    // Calculate vault revision
    const totalVersions = secrets.reduce((acc, s) => acc + (s.versions[0]?.version ?? 0), 0);
    const revision = `${secrets.length}.${totalVersions}`;

    return res.json({ secrets: decrypted, revision });
  } finally {
    dek.fill(0);
  }
};
