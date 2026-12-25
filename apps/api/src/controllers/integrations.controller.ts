import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../db/prisma';
import { encryptWithAad } from '../crypto/envelope';
import { getOrCreateProjectDek } from '../crypto/project-dek';
import { writeAuditLogTransactional } from '../middleware/audit';
import type { AuthRequest } from '../middleware/auth';
import { getProjectMembership } from '../middleware/rbac';
import { integrationTokenAad } from '../services/integrations/credentials';
import { ProviderSyncError } from '../services/integrations/providerHttp';
import { verifyRenderConnection } from '../services/integrations/render';
import {
  availableIntegrationLease, integrationAuditActor, IntegrationSyncBusy, runIntegrationSync,
} from '../services/integrations/syncRunner';
import { verifyVercelConnection } from '../services/integrations/vercel';

const ExternalId = z.string().trim().max(256).regex(/^[A-Za-z0-9_-]+$/);
const Targets = z.array(z.enum(['production', 'preview', 'development'])).min(1).max(3)
  .transform((targets) => [...new Set(targets)].sort());
const Common = {
  name: z.string().trim().min(1).max(80),
  environmentId: z.uuid(),
  externalProjectId: ExternalId,
  token: z.string().trim().max(4096).regex(/^[\x21-\x7e]+$/),
  autoSync: z.boolean().optional(),
  pruneMissing: z.boolean().optional(),
};
const CreateIntegration = z.discriminatedUnion('provider', [
  z.strictObject({
    ...Common,
    provider: z.literal('vercel'),
    externalTeamId: ExternalId.optional(),
    externalTargets: Targets.default(['production']),
  }),
  z.strictObject({ ...Common, provider: z.literal('render') }),
]);
const UpdateIntegration = z.strictObject({
  autoSync: z.boolean().optional(),
  pruneMissing: z.boolean().optional(),
  externalTargets: Targets.optional(),
}).refine((patch) => Object.keys(patch).length > 0);

const metadataSelect = {
  id: true,
  projectId: true,
  environmentId: true,
  environment: { select: { name: true } },
  provider: true,
  name: true,
  externalProjectId: true,
  externalTeamId: true,
  externalTargets: true,
  autoSync: true,
  pruneMissing: true,
  lastSyncedAt: true,
  lastSyncStatus: true,
  lastSyncError: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PlatformIntegrationSelect;

type IntegrationHandler = (req: AuthRequest, res: Response, projectId: string) => Promise<unknown>;

function forIntegrationAdmin(handler: IntegrationHandler) {
  return async (req: AuthRequest, res: Response) => {
    try {
      if (!req.user) return res.status(401).json({ error: 'Authentication required' });
      const membership = await getProjectMembership(req.user.id, req.params.projectId);
      if (membership.role !== 'OWNER' && membership.role !== 'ADMIN') {
        return res.status(403).json({ error: 'Project owner or admin required' });
      }
      res.setHeader('Cache-Control', 'no-store');
      return await handler(req, res, membership.projectId);
    } catch (err) {
      if (err instanceof ProviderSyncError) return res.status(502).json({ error: err.message });
      if (err instanceof IntegrationSyncBusy) return res.status(409).json({ error: 'Integration sync is in progress' });
      return res.status(500).json({ error: 'Integration request failed' });
    }
  };
}

export const listIntegrations = forIntegrationAdmin(async (_req, res, projectId) => {
  const integrations = await prisma.platformIntegration.findMany({
    where: { projectId },
    select: metadataSelect,
    orderBy: { createdAt: 'desc' },
  });
  return res.json(integrations);
});

export const createIntegration = forIntegrationAdmin(async (req, res, projectId) => {
  const parsed = CreateIntegration.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid integration settings' });
  const input = parsed.data;
  const { environmentId, provider, token } = input;
  if (!(await prisma.environment.findFirst({ where: { id: environmentId, projectId }, select: { id: true } }))) {
    return res.status(404).json({ error: 'Environment not found' });
  }

  let externalProjectId = input.externalProjectId;
  if (input.provider === 'vercel') {
    externalProjectId = await verifyVercelConnection(token, externalProjectId, input.externalTeamId);
  } else {
    await verifyRenderConnection(token, externalProjectId);
  }

  const id = randomUUID();
  const dek = await getOrCreateProjectDek(projectId);
  let encrypted;
  try {
    encrypted = encryptWithAad(dek, token, integrationTokenAad({ id, projectId, environmentId, provider }));
  } finally {
    dek.fill(0);
  }

  const integration = await prisma.$transaction(async (tx) => {
    const { kekVersion } = await tx.project.findUniqueOrThrow({ where: { id: projectId }, select: { kekVersion: true } });
    const created = await tx.platformIntegration.create({
      data: {
        id, projectId, environmentId, provider, externalProjectId, kekVersion,
        name: input.name,
        autoSync: input.autoSync,
        pruneMissing: input.pruneMissing,
        externalTeamId: input.provider === 'vercel' ? input.externalTeamId : undefined,
        externalTargets: input.provider === 'vercel' ? input.externalTargets : [],
        encryptedToken: encrypted.ciphertext,
        tokenNonce: encrypted.nonce,
        tokenAuthTag: encrypted.authTag,
        tokenAad: encrypted.aad,
        createdById: req.user!.id,
      },
      select: metadataSelect,
    });
    await writeAuditLogTransactional(integrationAuditActor(req), {
      action: 'INTEGRATION_CREATED', resourceType: 'INTEGRATION', resourceId: id, projectId, environmentId,
      metadata: { provider },
    }, tx);
    return created;
  });
  return res.status(201).json(integration);
});

export const syncIntegration = forIntegrationAdmin(async (req, res, projectId) => {
  const result = await runIntegrationSync(req.params.integrationId, req, projectId);
  if (!result) return res.status(404).json({ error: 'Integration not found' });
  return res.json(result);
});

export const updateIntegration = forIntegrationAdmin(async (req, res, projectId) => {
  const parsed = UpdateIntegration.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid integration settings' });
  const where = { id: req.params.integrationId, projectId };
  const result = await prisma.$transaction(async (tx) => {
    const integration = await tx.platformIntegration.findFirst({
      where, select: { id: true, provider: true, environmentId: true },
    });
    if (!integration) return { status: 404, error: 'Integration not found' };
    if (parsed.data.externalTargets && integration.provider !== 'vercel') {
      return { status: 400, error: 'Only Vercel supports deployment targets' };
    }

    const changed = await tx.platformIntegration.updateMany({
      where: { ...where, ...availableIntegrationLease() }, data: parsed.data,
    });
    if (!changed.count) throw new IntegrationSyncBusy();
    await writeAuditLogTransactional(integrationAuditActor(req), {
      action: 'INTEGRATION_UPDATED', resourceType: 'INTEGRATION', resourceId: integration.id,
      projectId, environmentId: integration.environmentId,
    }, tx);
    const data = await tx.platformIntegration.findUniqueOrThrow({ where, select: metadataSelect });
    return { status: 200, data };
  });
  return res.status(result.status).json('error' in result ? { error: result.error } : result.data);
});

export const deleteIntegration = forIntegrationAdmin(async (req, res, projectId) => {
  const where = { id: req.params.integrationId, projectId };
  const deleted = await prisma.$transaction(async (tx) => {
    const integration = await tx.platformIntegration.findFirst({
      where, select: { id: true, environmentId: true },
    });
    if (!integration) return false;

    const result = await tx.platformIntegration.deleteMany({ where: { ...where, ...availableIntegrationLease() } });
    if (!result.count) throw new IntegrationSyncBusy();
    await writeAuditLogTransactional(integrationAuditActor(req), {
      action: 'INTEGRATION_DELETED', resourceType: 'INTEGRATION', resourceId: integration.id,
      projectId, environmentId: integration.environmentId,
    }, tx);
    return true;
  });
  if (!deleted) return res.status(404).json({ error: 'Integration not found' });
  return res.status(204).end();
});
