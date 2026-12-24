/**
 * Integration tests for Phase 2 & 3: Permissions, RBAC, Soft-delete/Restore, Prune & Revision tracking.
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import prisma from '../db/prisma';
import { issueTestAccessToken } from './auth-fixtures';
import crypto from 'node:crypto';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-at-least-32-characters-long';
process.env.MASTER_KEK = process.env.MASTER_KEK || 'a'.repeat(64);
process.env.NODE_ENV = 'test';

let app: any;

beforeAll(async () => {
  const mod = await import('../server.js');
  app = mod.default;
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createTestUser(emailPrefix: string) {
  const { hashPassword } = await import('../crypto/password.js');
  return prisma.user.create({
    data: {
      email: `${emailPrefix}-${Date.now()}-${Math.random().toString(36).substring(7)}@test.invalid`,
      username: `${emailPrefix}_${Date.now()}`,
      passwordHash: await hashPassword('TestPassword12345!'),
      emailVerified: true,
    },
  });
}

describe('Phase 2 & Phase 3 — Permissions & Lifecycle', { timeout: 45000 }, () => {
  let owner: any;
  let ownerCliToken: string;
  let dev: any;
  let devCliToken: string;
  let viewer: any;
  let viewerCliToken: string;
  let project: any;
  let devEnv: any;
  let prodEnv: any;
  let devMember: any;

  beforeAll(async () => {
    owner = await createTestUser('perm-owner');
    ownerCliToken = await issueTestAccessToken(prisma, owner.id, 'cli');

    dev = await createTestUser('perm-dev');
    devCliToken = await issueTestAccessToken(prisma, dev.id, 'cli');

    viewer = await createTestUser('perm-viewer');
    viewerCliToken = await issueTestAccessToken(prisma, viewer.id, 'cli');

    const timestamp = Date.now();
    project = await prisma.project.create({
      data: {
        name: `Permissions Project ${timestamp}`,
        slug: `perm-proj-${timestamp}-${Math.random().toString(36).substring(7)}`,
        ownerId: owner.id,
        environments: {
          create: [
            { name: 'development', protected: false },
            { name: 'production', protected: true },
          ],
        },
      },
      include: { environments: true },
    });

    devEnv = project.environments.find((e: any) => e.name === 'development');
    prodEnv = project.environments.find((e: any) => e.name === 'production');

    // Add memberships
    await prisma.projectMember.create({
      data: { projectId: project.id, userId: owner.id, role: 'OWNER' },
    });

    devMember = await prisma.projectMember.create({
      data: { projectId: project.id, userId: dev.id, role: 'DEVELOPER' },
    });

    await prisma.projectMember.create({
      data: { projectId: project.id, userId: viewer.id, role: 'VIEWER' },
    });
  });

  test('1. Owner pushes initial secrets into dev and prod', async () => {
    const pushDev = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${ownerCliToken}`)
      .send({
        environmentId: devEnv.id,
        secrets: [
          { key: 'API_KEY', value: 'dev-secret-123' },
          { key: 'DEBUG_MODE', value: 'true' },
        ],
      });
    expect(pushDev.status).toBe(200);
    expect(pushDev.body.revision).toBeDefined();

    const pushProd = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${ownerCliToken}`)
      .send({
        environmentId: prodEnv.id,
        secrets: [{ key: 'API_KEY', value: 'prod-secret-999' }],
      });
    expect(pushProd.status).toBe(200);
  });

  test('2. VIEWER can list metadata but is blocked from values, pull, and push', async () => {
    // List metadata allowed
    const listRes = await request(app)
      .get(`/api/projects/${project.id}/environments/${devEnv.id}/secrets`)
      .set('Authorization', `Bearer ${viewerCliToken}`);
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body)).toBe(true);
    expect(listRes.body.length).toBe(2);
    expect(listRes.body[0].key).toBeDefined();
    expect(listRes.body[0].value).toBeUndefined(); // never returns value

    const secretId = listRes.body[0].id;

    // Reveal blocked
    const revealRes = await request(app)
      .get(`/api/projects/${project.id}/environments/${devEnv.id}/secrets/${secretId}/reveal`)
      .set('Authorization', `Bearer ${viewerCliToken}`);
    expect(revealRes.status).toBe(403);
    expect(revealRes.body.error).toMatch(/VIEWER/i);

    // Pull blocked
    const pullRes = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${viewerCliToken}`)
      .send({ environmentId: devEnv.id });
    expect(pullRes.status).toBe(403);

    // Push blocked
    const pushRes = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${viewerCliToken}`)
      .send({
        environmentId: devEnv.id,
        secrets: [{ key: 'HACK', value: 'val' }],
      });
    expect(pushRes.status).toBe(403);
  });

  test('3. DEVELOPER can read/write development but is blocked from production without grant', async () => {
    // Dev can pull development
    const pullDev = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${devCliToken}`)
      .send({ environmentId: devEnv.id });
    expect(pullDev.status).toBe(200);
    expect(pullDev.body.secrets.API_KEY).toBe('dev-secret-123');

    // Dev is blocked from protected production
    const pullProd = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${devCliToken}`)
      .send({ environmentId: prodEnv.id });
    expect(pullProd.status).toBe(403);
    expect(pullProd.body.error).toMatch(/grant required/i);

    // Grant access to production for this developer
    await prisma.environmentMemberGrant.create({
      data: {
        memberId: devMember.id,
        environmentId: prodEnv.id,
        canPull: true,
        grantedById: owner.id,
      },
    });

    // Now Dev can pull production
    const pullProdGranted = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${devCliToken}`)
      .send({ environmentId: prodEnv.id });
    expect(pullProdGranted.status).toBe(200);
    expect(pullProdGranted.body.secrets.API_KEY).toBe('prod-secret-999');
  });

  test('4. Soft-delete and restore secret preserves history', async () => {
    // List dev secrets to get API_KEY id
    const listRes = await request(app)
      .get(`/api/projects/${project.id}/environments/${devEnv.id}/secrets`)
      .set('Authorization', `Bearer ${ownerCliToken}`);
    expect(listRes.status).toBe(200);
    const apiKeySecret = listRes.body.find((s: any) => s.key === 'API_KEY');
    expect(apiKeySecret).toBeDefined();

    // Soft delete API_KEY
    const delRes = await request(app)
      .delete(`/api/projects/${project.id}/environments/${devEnv.id}/secrets/${apiKeySecret.id}`)
      .set('Authorization', `Bearer ${ownerCliToken}`);
    expect(delRes.status).toBe(200);

    // Verify secret is soft-deleted: not in list
    const listAfterDel = await request(app)
      .get(`/api/projects/${project.id}/environments/${devEnv.id}/secrets`)
      .set('Authorization', `Bearer ${ownerCliToken}`);
    expect(listAfterDel.body.find((s: any) => s.key === 'API_KEY')).toBeUndefined();

    // Verify secret is not in pull
    const pullAfterDel = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${ownerCliToken}`)
      .send({ environmentId: devEnv.id });
    expect(pullAfterDel.body.secrets.API_KEY).toBeUndefined();

    // Restore secret
    const restoreRes = await request(app)
      .post(`/api/projects/${project.id}/environments/${devEnv.id}/secrets/API_KEY/restore`)
      .set('Authorization', `Bearer ${ownerCliToken}`);
    expect(restoreRes.status).toBe(200);

    // Verify secret is back in pull
    const pullAfterRestore = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${ownerCliToken}`)
      .send({ environmentId: devEnv.id });
    expect(pullAfterRestore.body.secrets.API_KEY).toBe('dev-secret-123');
  });

  test('5. Push with prune deletes remote keys missing locally', async () => {
    // Push only ONLY_THIS_KEY with prune: true
    const prunePush = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${ownerCliToken}`)
      .send({
        environmentId: devEnv.id,
        secrets: [{ key: 'ONLY_THIS_KEY', value: 'active-value' }],
        prune: true,
      });
    expect(prunePush.status).toBe(200);

    const pullRes = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${ownerCliToken}`)
      .send({ environmentId: devEnv.id });
    expect(pullRes.status).toBe(200);
    expect(pullRes.body.secrets.ONLY_THIS_KEY).toBe('active-value');
    expect(pullRes.body.secrets.API_KEY).toBeUndefined();
    expect(pullRes.body.secrets.DEBUG_MODE).toBeUndefined();
  });

  test('6. Service tokens are scoped to their environment', async () => {
    // Create service token for devEnv
    const rawToken = `cloak_svc_${crypto.randomBytes(32).toString('hex')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await prisma.serviceToken.create({
      data: {
        name: 'ci-runner',
        tokenHash,
        userId: owner.id,
        projectId: project.id,
        environmentId: devEnv.id,
        scopes: ['pull'],
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    // Pull from devEnv succeeds
    const pullDev = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ environmentId: devEnv.id });
    expect(pullDev.status).toBe(200);
    expect(pullDev.body.secrets.ONLY_THIS_KEY).toBe('active-value');

    // Pull from prodEnv fails with scope error
    const pullProd = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ environmentId: prodEnv.id });
    expect(pullProd.status).toBe(403);
    expect(pullProd.body.error).toMatch(/not scoped/i);
  });
});
