import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { generateAccessToken, hashToken } from '../auth/tokens';

const db = vi.hoisted(() => {
  const auditLog = { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) };
  const user = { findUnique: vi.fn().mockResolvedValue({ actorRef: 'synthetic-actor' }) };
  const auditTransaction = { auditLog, user, $executeRaw: vi.fn().mockResolvedValue(1) };
  return {
    auditLog,
    $transaction: async (run: (tx: typeof auditTransaction) => Promise<void>) => run(auditTransaction),
    cliDevice: { findUnique: vi.fn() },
    environment: { findUnique: vi.fn() },
    project: { findUnique: vi.fn() },
    secret: { findMany: vi.fn().mockResolvedValue([]) },
    serviceToken: { findUnique: vi.fn(), update: vi.fn().mockResolvedValue({}) },
  };
});
vi.mock('../db/prisma', () => ({ default: db }));

const app = express();
const token = 'cloak-env_svc_synthetic-sync-rate-test';
const userId = randomUUID();
const projectId = randomUUID();
const environmentId = randomUUID();
const deviceId = randomUUID();
const serviceToken = {
  id: randomUUID(),
  userId,
  projectId,
  environmentId,
  scopes: ['pull'],
  revoked: false,
  expiresAt: new Date(Date.now() + 60_000),
};

beforeAll(async () => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('JWT_SECRET', 'synthetic-jwt-secret-for-sync-rate-limit-test');
  vi.stubEnv('AUDIT_HMAC_KEY', 'synthetic-audit-key-for-sync-rate-limit-test');
  vi.stubEnv('MASTER_KEK', '01'.repeat(32));
  vi.stubEnv('MASTER_KEKS', '');
  vi.stubEnv('ACTIVE_KEK_VERSION', 'v1');

  const { wrapDek } = await import('../crypto/kek.js');
  db.project.findUnique.mockResolvedValue({
    wrappedDek: wrapDek(Buffer.alloc(32, 2), projectId, 'v1'),
    kekVersion: 'v1',
  });
  db.environment.findUnique.mockResolvedValue({
    id: environmentId,
    projectId,
    project: { ownerId: userId },
  });
  db.cliDevice.findUnique.mockResolvedValue({ id: deviceId, userId, revoked: false });
  db.serviceToken.findUnique.mockImplementation(async ({ where }) =>
    where.tokenHash === hashToken(token) ? serviceToken : null,
  );

  const { default: syncRoutes } = await import('../routes/sync.routes.js');
  app.use(express.json());
  app.use('/api/sync', syncRoutes as unknown as express.Router);
  // Initialize the stores in test mode, then enable the real in-memory limiters.
  vi.stubEnv('NODE_ENV', 'development');
});

afterAll(() => {
  vi.unstubAllEnvs();
});

function pull(bearer = token, body = {}) {
  return request(app).post('/api/sync/pull').set('Authorization', `Bearer ${bearer}`).send(body);
}

test('service and CLI pulls consume their own rate limit buckets', async () => {
  const service = await pull();
  expect(service.status).toBe(200);
  expect(service.headers['ratelimit-policy']).toContain('q=500');
  expect(service.headers.ratelimit).toContain('r=499');
  expect(db.auditLog.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ action: 'SYNC_PULL', environmentId }),
  });

  const cli = await pull(generateAccessToken(userId, 'cli', { deviceId }), { environmentId });
  expect(cli.status).toBe(200);
  expect(cli.headers['ratelimit-policy']).toContain('q=200');
  expect(cli.headers.ratelimit).toContain('r=199');
});

test('service pulls still enforce the environment, pull scope, and revocation', async () => {
  const auditWrites = db.auditLog.create.mock.calls.length;
  const wrongEnvironment = await pull(token, { environmentId: randomUUID() });
  expect(wrongEnvironment.status).toBe(403);
  expect(wrongEnvironment.body.error).toMatch(/not scoped to this environment/);

  db.serviceToken.findUnique.mockResolvedValueOnce({ ...serviceToken, scopes: [] });
  const wrongScope = await pull();
  expect(wrongScope.status).toBe(403);
  expect(wrongScope.body.error).toMatch(/lacks pull scope/);

  db.serviceToken.findUnique.mockResolvedValueOnce({ ...serviceToken, revoked: true });
  const revoked = await pull();
  expect(revoked.status).toBe(401);
  expect(revoked.body.error).toMatch(/Invalid service token/);
  expect(db.auditLog.create).toHaveBeenCalledTimes(auditWrites);
});

test('a service pull fails closed when its transactional audit write fails', async () => {
  db.auditLog.create.mockRejectedValueOnce(new Error('Synthetic audit failure'));
  db.project.findUnique.mockClear();
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const response = await pull();
    expect(response.status).toBe(500);
    expect(response.body.error).toMatch(/Audit failure/);
    expect(response.body.secrets).toBeUndefined();
    expect(db.project.findUnique).not.toHaveBeenCalled();
  } finally {
    consoleError.mockRestore();
  }
});
