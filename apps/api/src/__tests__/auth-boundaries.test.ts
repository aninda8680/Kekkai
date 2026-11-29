import { beforeAll, describe, expect, test, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const sessions = new Map<string, { id: string; userId: string; expiresAt: Date }>();
const devices = new Map<string, { id: string; userId: string; revoked: boolean }>();
let serviceAccess = true;
const serviceTokens = new Map<string, any>();
vi.mock('../db/prisma', () => ({ default: {
  webSession: { findUnique: vi.fn(async ({ where }: any) => sessions.get(where.id) ?? null) },
  cliDevice: { findUnique: vi.fn(async ({ where }: any) => devices.get(where.id) ?? null) },
  serviceToken: { findUnique: vi.fn(async ({ where }: any) => serviceTokens.get(where.tokenHash) ?? null),
    update: vi.fn(async () => ({})) },
} }));
vi.mock('../middleware/rbac', () => ({ canAccessEnvironmentSecrets: vi.fn(async () => ({ allowed: serviceAccess })) }));

let app: express.Express;
let generateAccessToken: typeof import('../auth/tokens.js').generateAccessToken;

beforeAll(async () => {
  process.env.JWT_SECRET = 'synthetic-jwt-secret-32-characters-minimum';
  const auth = await import('../middleware/auth.js');
  ({ generateAccessToken } = await import('../auth/tokens.js'));
  app = express();
  app.get('/metadata', auth.requireAuth, (_req, res) => res.json({ ok: true }));
  app.get('/reveal', auth.requireAuth, auth.requireCliToken, (_req, res) => res.json({ ok: true }));
  app.post('/api/sync/pull', auth.requireAuth, (_req, res) => res.json({ ok: true }));
});

describe('JWT and immediate revocation boundaries', () => {
  test('CLI JWT is short lived and a revoked device is rejected', async () => {
    devices.set('device-a', { id: 'device-a', userId: 'user-a', revoked: false });
    const token = generateAccessToken('user-a', 'cli', { deviceId: 'device-a' });
    expect((jwt.decode(token) as jwt.JwtPayload).exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect((await request(app).get('/reveal').set('Authorization', `Bearer ${token}`)).status).toBe(200);
    devices.get('device-a')!.revoked = true;
    expect((await request(app).get('/reveal').set('Authorization', `Bearer ${token}`)).status).toBe(401);
  });

  test('web token cannot reveal and revoked web session fails immediately', async () => {
    sessions.set('session-a', { id: 'session-a', userId: 'user-a', expiresAt: new Date(Date.now() + 60_000) });
    const token = generateAccessToken('user-a', 'web', { sessionId: 'session-a' });
    expect((await request(app).get('/metadata').set('Authorization', `Bearer ${token}`)).status).toBe(200);
    expect((await request(app).get('/reveal').set('Authorization', `Bearer ${token}`)).status).toBe(403);
    sessions.delete('session-a');
    expect((await request(app).get('/metadata').set('Authorization', `Bearer ${token}`)).status).toBe(401);
  });

  test('missing context, expired, wrong issuer/audience/signature are denied', async () => {
    const secret = process.env.JWT_SECRET!;
    const options = { algorithm: 'HS256' as const, issuer: 'cloak-env-api', audience: 'cloak-env-client' };
    const tokens = [
      generateAccessToken('user-a', 'cli'),
      generateAccessToken('user-a', 'web'),
      jwt.sign({ userId: 'user-a', tokenType: 'cli', deviceId: 'device-a' }, secret, { ...options, expiresIn: -1 }),
      jwt.sign({ userId: 'user-a', tokenType: 'cli', deviceId: 'device-a' }, secret, { ...options, issuer: 'other' }),
      jwt.sign({ userId: 'user-a', tokenType: 'cli', deviceId: 'device-a' }, secret, { ...options, audience: 'other' }),
      jwt.sign({ userId: 'user-a', tokenType: 'cli', deviceId: 'device-a' }, 'wrong-signing-secret', options),
    ];
    for (const token of tokens) {
      expect((await request(app).get('/metadata').set('Authorization', `Bearer ${token}`)).status).toBe(401);
    }
  });

  test('service token is restricted to pull and loses access with membership', async () => {
    const raw = `cloak_svc_${'b'.repeat(64)}`;
    const hash = await import('node:crypto').then(({ createHash }) => createHash('sha256').update(raw).digest('hex'));
    serviceTokens.set(hash, { id: 'svc-a', userId: 'user-a', projectId: 'project-a', environmentId: 'env-a',
      scopes: ['pull'], revoked: false, expiresAt: new Date(Date.now() + 60_000) });
    expect((await request(app).get('/reveal').set('Authorization', `Bearer ${raw}`)).status).toBe(403);
    expect((await request(app).post('/api/sync/pull').set('Authorization', `Bearer ${raw}`)).status).toBe(200);
    serviceAccess = false;
    expect((await request(app).post('/api/sync/pull').set('Authorization', `Bearer ${raw}`)).status).toBe(403);
  });
});
