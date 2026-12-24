/**
 * Milestone 1.1 — Authorization and Scope Hardening Tests
 *
 * Verifies:
 *  1. DELETE /api/audit route is removed (returns 404)
 *  2. Service token on /reveal returns 403
 *  3. Service token on /sync/push returns 403
 *  4. Service token for env A cannot pull env B (returns 403)
 *  5. Service token for project A cannot pull project B (returns 403)
 *  6. Cross-project clone / secret / environment access returns 404
 *  7. VIEWER role on /sync/pull returns 403 (strict assertion)
 *  8. VIEWER role on /reveal returns 403 (strict assertion)
 *  9. JWT algorithm pinning (HS256) and iss/aud validation
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import prisma from '../db/prisma';
import { hashToken } from '../auth/tokens';
import { issueTestAccessToken } from './auth-fixtures';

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

async function createTestUser(suffix: string) {
  const { hashPassword } = await import('../crypto/password.js');
  return prisma.user.create({
    data: {
      email: `m1-1-${suffix}-${Date.now()}@test.invalid`,
      passwordHash: await hashPassword('TestPassword12345!'),
      emailVerified: true,
    },
  });
}

async function createTestProject(ownerId: string, name: string) {
  return prisma.project.create({
    data: {
      name,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      environments: {
        create: [
          { name: 'development' },
          { name: 'staging' },
          { name: 'production', protected: true },
        ],
      },
    },
    include: { environments: true },
  });
}

describe('Milestone 1.1 — Authorization, Scope & Route Hardening', () => {
  let userOwner: any;
  let userViewer: any;
  let projectA: any;
  let projectB: any;
  let devEnvA: any;
  let stagingEnvA: any;
  let devEnvB: any;
  let ownerCliToken: string;
  let viewerCliToken: string;
  let rawServiceTokenA: string;
  let serviceTokenRecordA: any;
  let secretInEnvA: any;

  beforeAll(async () => {
    userOwner = await createTestUser('owner');
    userViewer = await createTestUser('viewer');

    projectA = await createTestProject(userOwner.id, 'Project Alpha');
    projectB = await createTestProject(userOwner.id, 'Project Beta');

    devEnvA = projectA.environments.find((e: any) => e.name === 'development');
    stagingEnvA = projectA.environments.find((e: any) => e.name === 'staging');
    devEnvB = projectB.environments.find((e: any) => e.name === 'development');

    // Add viewer to projectA
    await prisma.projectMember.create({
      data: {
        userId: userViewer.id,
        projectId: projectA.id,
        role: 'VIEWER',
      },
    });

    ownerCliToken = await issueTestAccessToken(prisma, userOwner.id, 'cli');
    viewerCliToken = await issueTestAccessToken(prisma, userViewer.id, 'cli');

    // Create a service token scoped to projectA, devEnvA
    rawServiceTokenA = `cloak_svc_${crypto.randomBytes(32).toString('hex')}`;
    const tokenHash = hashToken(rawServiceTokenA);
    serviceTokenRecordA = await prisma.serviceToken.create({
      data: {
        name: 'ci-token-devA',
        tokenHash,
        userId: userOwner.id,
        projectId: projectA.id,
        environmentId: devEnvA.id,
        scopes: ['pull'],
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    // Seed a secret in devEnvA
    secretInEnvA = await prisma.secret.create({
      data: {
        environmentId: devEnvA.id,
        key: 'ALPHA_KEY',
        createdById: userOwner.id,
        updatedById: userOwner.id,
      },
    });
    await prisma.secretVersion.create({
      data: {
        secretId: secretInEnvA.id,
        version: 1,
        ciphertext: 'mock-cipher',
        nonce: 'mock-nonce',
        authTag: 'mock-tag',
        aad: 'mock-aad',
        kekVersion: 'v1',
        createdById: userOwner.id,
      },
    });
  });

  afterAll(async () => {
    await prisma.serviceToken.deleteMany({ where: { projectId: { in: [projectA.id, projectB.id] } } }).catch(() => {});
    await prisma.projectMember.deleteMany({ where: { projectId: { in: [projectA.id, projectB.id] } } }).catch(() => {});
    await prisma.secretVersion.deleteMany({ where: { secret: { environment: { projectId: { in: [projectA.id, projectB.id] } } } } }).catch(() => {});
    await prisma.secret.deleteMany({ where: { environment: { projectId: { in: [projectA.id, projectB.id] } } } }).catch(() => {});
    await prisma.environment.deleteMany({ where: { projectId: { in: [projectA.id, projectB.id] } } }).catch(() => {});
    await prisma.project.deleteMany({ where: { id: { in: [projectA.id, projectB.id] } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: [userOwner.id, userViewer.id] } } }).catch(() => {});
  });

  // 1. Audit Route Removal
  test('1. DELETE /api/audit route is removed entirely → 404', async () => {
    const res = await request(app)
      .delete('/api/audit')
      .set('Authorization', `Bearer ${ownerCliToken}`);
    expect(res.status).toBe(404);
  });

  // 2. Service Token Scoping
  test('2. Service token on /reveal → 403', async () => {
    const res = await request(app)
      .get(`/api/projects/${projectA.id}/environments/${devEnvA.id}/secrets/${secretInEnvA.id}/reveal`)
      .set('Authorization', `Bearer ${rawServiceTokenA}`);
    expect(res.status).toBe(403);
  });

  test('3. Service token on /sync/push → 403', async () => {
    const res = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${rawServiceTokenA}`)
      .send({ environmentId: devEnvA.id, secrets: [{ key: 'NEW_KEY', value: 'val' }] });
    expect(res.status).toBe(403);
  });

  test('4. Service token for env A cannot pull env B (same project) → 403', async () => {
    const res = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${rawServiceTokenA}`)
      .send({ environmentId: stagingEnvA.id });
    expect(res.status).toBe(403);
  });

  test('5. Service token for project A cannot pull project B → 403', async () => {
    const res = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${rawServiceTokenA}`)
      .send({ environmentId: devEnvB.id });
    expect(res.status).toBe(403);
  });

  // 6. Cross-project parent scoping (IDOR defense)
  test('6. Cross-project cloneEnvironment (target in different project) → 404', async () => {
    const res = await request(app)
      .post(`/api/projects/${projectA.id}/environments/${devEnvA.id}/clone`)
      .set('Authorization', `Bearer ${ownerCliToken}`)
      .send({ targetEnvId: devEnvB.id });
    expect(res.status).toBe(404);
  });

  test('7. Cross-project secret reveal (secret not belonging to env/project) → 404', async () => {
    // Attempt to access secretInEnvA via projectB and devEnvB route parameters
    const res = await request(app)
      .get(`/api/projects/${projectB.id}/environments/${devEnvB.id}/secrets/${secretInEnvA.id}/reveal`)
      .set('Authorization', `Bearer ${ownerCliToken}`);
    expect(res.status).toBe(404);
  });

  test('8. Cross-project secret history → 404', async () => {
    const res = await request(app)
      .get(`/api/projects/${projectB.id}/environments/${devEnvB.id}/secrets/${secretInEnvA.id}/history`)
      .set('Authorization', `Bearer ${ownerCliToken}`);
    expect(res.status).toBe(404);
  });

  test('9. Cross-project secret delete → 404', async () => {
    const res = await request(app)
      .delete(`/api/projects/${projectB.id}/environments/${devEnvB.id}/secrets/${secretInEnvA.id}`)
      .set('Authorization', `Bearer ${ownerCliToken}`);
    expect(res.status).toBe(404);
  });

  // 10. Strict VIEWER assertions
  test('10. VIEWER cannot pull /sync/pull → strictly 403', async () => {
    const res = await request(app)
      .post('/api/sync/pull')
      .set('Authorization', `Bearer ${viewerCliToken}`)
      .send({ environmentId: devEnvA.id });
    expect(res.status).toBe(403);
  });

  test('11. VIEWER cannot reveal secret /reveal → strictly 403', async () => {
    const res = await request(app)
      .get(`/api/projects/${projectA.id}/environments/${devEnvA.id}/secrets/${secretInEnvA.id}/reveal`)
      .set('Authorization', `Bearer ${viewerCliToken}`);
    expect(res.status).toBe(403);
  });

  // 12. JWT Hardening: algorithm pinning and iss/aud validation
  test('12. JWT with algorithm "none" → 401', async () => {
    // Unsigned token
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
      userId: userOwner.id,
      tokenType: 'cli',
      iss: 'cloak-env-api',
      aud: 'cloak-env-client',
    })).toString('base64url');
    const unsignedToken = `${header}.${payload}.`;

    const res = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${unsignedToken}`);
    expect(res.status).toBe(401);
  });

  test('13. JWT with wrong issuer or audience → 401', async () => {
    const secret = process.env.JWT_SECRET!;
    const badIss = jwt.sign(
      { userId: userOwner.id, tokenType: 'cli' },
      secret,
      { algorithm: 'HS256', issuer: 'attacker-issuer', audience: 'cloak-env-client' }
    );
    const badAud = jwt.sign(
      { userId: userOwner.id, tokenType: 'cli' },
      secret,
      { algorithm: 'HS256', issuer: 'cloak-env-api', audience: 'wrong-client' }
    );

    const resIss = await request(app).get('/api/projects').set('Authorization', `Bearer ${badIss}`);
    const resAud = await request(app).get('/api/projects').set('Authorization', `Bearer ${badAud}`);

    expect(resIss.status).toBe(401);
    expect(resAud.status).toBe(401);
  });
});
