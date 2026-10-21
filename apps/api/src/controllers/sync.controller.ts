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
import { wrapDek, unwrapDek, getActiveKekVersion, KEK_VERSION } from '../crypto/kek';
import { generateDek, encryptValue, decryptValue } from '../crypto/envelope';

const PushSchema = z.object({
  environmentId: z.string().uuid(),
  secrets: z.array(z.object({
    key: z.string().min(1).max(256).regex(/^[A-Z0-9_]+$/),
    value: z.string().max(65536),
  })),
  prune: z.boolean().optional(),
});

const PullSchema = z.object({
  environmentId: z.string().uuid().optional(),
});

async function getOrCreateDek(projectId: string): Promise<Buffer> {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new Error('Project not found');
  if (project.wrappedDek) return unwrapDek(project.wrappedDek, projectId, project.kekVersion);
  const dek = generateDek();
  const activeKek = getActiveKekVersion();
  const wrapped = wrapDek(dek, projectId, activeKek);
  await prisma.project.update({ where: { id: projectId }, data: { wrappedDek: wrapped, kekVersion: activeKek } });
  return dek;
}

// ─── POST /sync/push ──────────────────────────────────────────────────────

export const syncPush = async (req: AuthRequest, res: Response) => {
  if (req.user?.tokenType !== 'cli') {
    return res.status(403).json({ error: 'CLI token required to push secrets' });
  }

  const parsed = PushSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });

  const { environmentId, secrets, prune } = parsed.data;

  const projectId = await getProjectIdFromEnvironment(environmentId);
  if (!projectId) return res.status(404).json({ error: 'Environment not found' });

  const access = await canAccessEnvironmentSecrets(req.user!.id, environmentId, 'write');
  if (!access.allowed) {
    return res.status(403).json({ error: access.reason ?? 'Insufficient permissions' });
  }

  const activeKek = getActiveKekVersion();
  const dek = await getOrCreateDek(projectId);
  try {
    // Load existing secrets for diff computation
  const existing = await prisma.secret.findMany({
    where: { environmentId },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });
  const existingMap = new Map(existing.map((s) => [s.key, s]));

  const diff: { key: string; status: 'added' | 'changed' | 'unchanged' | 'removed' }[] = [];
  const results: { key: string; version: number; status: string }[] = [];
  const incomingKeySet = new Set(secrets.map((s) => s.key));

  await prisma.$transaction(
    async (tx) => {
      for (const { key, value } of secrets) {
      const existingSecret = existingMap.get(key);

      if (!existingSecret) {
        // New secret — generate UUID before encryption so secretId is bound in AAD
        const secretId = crypto.randomUUID();
        const encrypted = encryptValue(dek, value, {
          projectId,
          environmentId,
          secretId,
          key,
          version: 1,
        });

        await tx.secret.create({
          data: {
            id: secretId,
            environmentId,
            key,
            createdById: req.user!.id,
            updatedById: req.user!.id,
          },
        });
        await tx.secretVersion.create({
          data: {
            secretId,
            version: 1,
            ciphertext: encrypted.ciphertext,
            nonce: encrypted.nonce,
            authTag: encrypted.authTag,
            aad: encrypted.aad,
            kekVersion: activeKek,
            createdById: req.user!.id,
          },
        });
        diff.push({ key, status: 'added' });
        results.push({ key, version: 1, status: 'added' });
      } else {
        // If previously soft-deleted, revive it
        const wasDeleted = existingSecret.deletedAt !== null;
        if (wasDeleted) {
          await tx.secret.update({
            where: { id: existingSecret.id },
            data: { deletedAt: null, updatedAt: new Date(), updatedById: req.user!.id },
          });
        }

        // Check if value actually changed by comparing decrypted value with derived AAD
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
              continue; // Skip — no change
            }
          } catch {
            // If decryption fails, treat as changed
          }
        }

        // Value changed or revived — create new version
        const nextVersion = (latestVersion?.version ?? 0) + 1;
        const encrypted = encryptValue(dek, value, {
          projectId,
          environmentId,
          secretId: existingSecret.id,
          key,
          version: nextVersion,
        });
        await tx.secretVersion.create({
          data: {
            secretId: existingSecret.id,
            version: nextVersion,
            ciphertext: encrypted.ciphertext,
            nonce: encrypted.nonce,
            authTag: encrypted.authTag,
            aad: encrypted.aad,
            kekVersion: activeKek,
            createdById: req.user!.id,
          },
        });
        await tx.secret.update({
          where: { id: existingSecret.id },
          data: { updatedAt: new Date(), updatedById: req.user!.id, deletedAt: null },
        });
        diff.push({ key, status: wasDeleted ? 'added' : 'changed' });
        results.push({ key, version: nextVersion, status: wasDeleted ? 'added' : 'changed' });
      }
    }

    // Handle prune: delete active keys that no longer exist in the pushed payload
    if (prune) {
      for (const secret of existing) {
        if (secret.deletedAt === null && !incomingKeySet.has(secret.key)) {
          await tx.secret.update({
            where: { id: secret.id },
            data: { deletedAt: new Date(), updatedById: req.user!.id },
          });
          diff.push({ key: secret.key, status: 'removed' });
          results.push({ key: secret.key, version: secret.versions[0]?.version ?? 1, status: 'pruned' });
        }
      }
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
            keys: changed.map((d) => d.key), // key names only — never values
          },
        },
        tx
      );
    }
  }, { maxWait: 10000, timeout: 30000 });

  // Calculate new revision
  const currentActive = await prisma.secret.findMany({
    where: { environmentId, deletedAt: null },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });
  const totalVersions = currentActive.reduce((acc, s) => acc + (s.versions[0]?.version ?? 0), 0);
  const revision = `${currentActive.length}.${totalVersions}`;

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

  const projectId = await getProjectIdFromEnvironment(environmentId);
  if (!projectId) return res.status(404).json({ error: 'Environment not found' });

  if (req.user?.tokenType === 'service') {
    if (req.user.serviceEnvId && req.user.serviceEnvId !== environmentId) {
      return res.status(403).json({ error: 'Service token is not scoped to this environment' });
    }
    if (req.user.serviceProjectId && req.user.serviceProjectId !== projectId) {
      return res.status(403).json({ error: 'Service token is not scoped to this project' });
    }
  } else {
    const access = await canAccessEnvironmentSecrets(req.user!.id, environmentId, 'read_values');
    if (!access.allowed) {
      return res.status(403).json({ error: access.reason ?? 'Access denied' });
    }
  }

  const secrets = await prisma.secret.findMany({
    where: { environmentId, deletedAt: null },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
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
