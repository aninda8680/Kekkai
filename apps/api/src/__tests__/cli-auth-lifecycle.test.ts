import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'synthetic-jwt-secret-32-characters-minimum';
process.env.MASTER_KEK = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.AUDIT_HMAC_KEY = 'synthetic-audit-hmac-key-32-characters-minimum';
process.env.DATABASE_URL = 'postgresql://user:pass@127.0.0.1:5432/synthetic';

// Stateful isolated in-memory store simulating PostgreSQL tables
const state = {
  users: new Map<string, any>(),
  webSessions: new Map<string, any>(),
  deviceCodes: new Map<string, any>(),
  refreshTokens: new Map<string, any>(),
  cliDevices: new Map<string, any>(),
  projects: new Map<string, any>(),
  environments: new Map<string, any>(),
  members: new Map<string, any>(),
  grants: new Set<string>(),
  secrets: new Map<string, any>(),
  auditLogs: [] as any[],
};

const mockDb: any = {
  $executeRaw: async () => 1,
  $transaction: async (cb: any) => {
    if (Array.isArray(cb)) return Promise.all(cb);
    return cb(mockDb);
  },
  user: {
    findUnique: async ({ where }: any) => {
      if (where.id) return state.users.get(where.id) ?? null;
      if (where.email) return [...state.users.values()].find((u) => u.email === where.email) ?? null;
      return null;
    },
    findFirst: async ({ where }: any) => {
      return [...state.users.values()].find((u) => u.email === where?.email || u.username === where?.username) ?? null;
    },
  },
  webSession: {
    findUnique: async ({ where }: any) => state.webSessions.get(where.id) ?? null,
    findFirst: async ({ where }: any) =>
      [...state.webSessions.values()].find((s) => s.sessionToken === where.sessionToken && s.userId === where.userId) ?? null,
    update: async ({ where, data }: any) => {
      const s = state.webSessions.get(where.id);
      if (!s) throw new Error('Not found');
      Object.assign(s, data);
      return s;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const s of state.webSessions.values()) {
        if (s.sessionToken === where.sessionToken) {
          Object.assign(s, data);
          count++;
        }
      }
      return { count };
    },
    deleteMany: async () => ({ count: 0 }),
  },
  deviceCode: {
    create: async ({ data }: any) => {
      const row = { id: crypto.randomUUID(), approved: false, burned: false, badAttempts: 0, lastPolledAt: null, ...data };
      state.deviceCodes.set(row.id, row);
      return row;
    },
    findUnique: async ({ where }: any) => {
      if (where.deviceCodeHash) return [...state.deviceCodes.values()].find((d) => d.deviceCodeHash === where.deviceCodeHash) ?? null;
      if (where.userCode) return [...state.deviceCodes.values()].find((d) => d.userCode === where.userCode) ?? null;
      return null;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const d of state.deviceCodes.values()) {
        if (where.id && d.id !== where.id) continue;
        if (where.burned !== undefined && d.burned !== where.burned) continue;
        if (where.approved !== undefined && d.approved !== where.approved) continue;
        if (where.expiresAt?.gt && d.expiresAt <= where.expiresAt.gt) continue;
        if (where.OR) {
          const okNull = where.OR.some((c: any) => c.lastPolledAt === null && d.lastPolledAt === null);
          const okLt = where.OR.some((c: any) => c.lastPolledAt?.lt && d.lastPolledAt && d.lastPolledAt < c.lastPolledAt.lt);
          if (!okNull && !okLt) continue;
        }
        Object.assign(d, data);
        count++;
      }
      return { count };
    },
  },
  refreshToken: {
    create: async ({ data }: any) => {
      const row = { id: crypto.randomUUID(), used: false, createdAt: new Date(), ...data };
      state.refreshTokens.set(row.id, row);
      return row;
    },
    findUnique: async ({ where }: any) =>
      [...state.refreshTokens.values()].find((r) => r.tokenHash === where.tokenHash) ?? null,
    findMany: async ({ where }: any) =>
      [...state.refreshTokens.values()].filter((r) => r.familyId === where.familyId),
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const r of state.refreshTokens.values()) {
        if (where.id && r.id !== where.id) continue;
        if (where.tokenHash && r.tokenHash !== where.tokenHash) continue;
        if (where.familyId && r.familyId !== where.familyId) continue;
        if (where.used !== undefined && r.used !== where.used) continue;
        if (where.expiresAt?.gt && r.expiresAt <= where.expiresAt.gt) continue;
        Object.assign(r, data);
        count++;
      }
      return { count };
    },
  },
  cliDevice: {
    create: async ({ data }: any) => {
      const row = { id: data.id || crypto.randomUUID(), revoked: false, lastUsedAt: new Date(), ...data };
      state.cliDevices.set(row.id, row);
      return row;
    },
    findUnique: async ({ where }: any) => state.cliDevices.get(where.id) ?? null,
    findFirst: async ({ where }: any) =>
      [...state.cliDevices.values()].find(
        (d) => d.familyId === where.familyId && d.userId === where.userId && d.revoked === where.revoked
      ) ?? null,
    update: async ({ where, data }: any) => {
      const d = state.cliDevices.get(where.id);
      if (!d) throw new Error('Not found');
      Object.assign(d, data);
      return d;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const d of state.cliDevices.values()) {
        if (where.familyId && d.familyId !== where.familyId) continue;
        Object.assign(d, data);
        count++;
      }
      return { count };
    },
  },
  project: {
    findMany: async () => [...state.projects.values()].map((p) => ({
      ...p,
      environments: [...state.environments.values()].filter((e) => e.projectId === p.id).map((e) => ({ ...e, _count: { secrets: 1 } })),
      _count: { members: 1 },
    })),
    findUnique: async ({ where }: any) => state.projects.get(where.id) ?? null,
    updateMany: async ({ where, data }: any) => {
      const p = state.projects.get(where.id);
      if (!p || p.wrappedDek !== where.wrappedDek) return { count: 0 };
      Object.assign(p, data);
      return { count: 1 };
    },
  },
  environment: {
    findUnique: async ({ where }: any) => {
      const env = state.environments.get(where.id);
      if (!env) return null;
      const proj = state.projects.get(env.projectId);
      const members = [...state.members.values()]
        .filter((m) => m.projectId === env.projectId)
        .map((m) => ({
          ...m,
          environmentGrants: state.grants.has(`${m.id}:${env.id}`) ? [{ canPull: true }] : [],
        }));
      return { ...env, project: { ...proj, members } };
    },
  },
  secret: {
    findMany: async ({ where }: any) =>
      [...state.secrets.values()].filter((s) => s.environmentId === where.environmentId && s.deletedAt === null),
  },
  auditLog: {
    findFirst: async () => state.auditLogs[state.auditLogs.length - 1] ?? null,
    create: async ({ data }: any) => {
      state.auditLogs.push(data);
      return data;
    },
  },
};

vi.mock('../db/prisma', () => ({ default: mockDb, closeDb: async () => {} }));

let server: http.Server;
let baseUrl: string;
let tmpHome: string;
let userId: string;
let webSessionId: string;
let webJwt: string;
let projectId: string;
let envId: string;
let memberId: string;

const CLI_BIN = path.resolve(__dirname, '../../../../packages/cli/dist/index.js');
const PLAINTEXT_SECRET = 'synthetic-top-secret-value-never-leak';

function runCli(args: string[], extraEnv: Record<string, string> = {}): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI_BIN, ...args],
      {
        env: {
          ...process.env,
          HOME: tmpHome,
          USERPROFILE: tmpHome,
          CLOAK_ENV_HOST: baseUrl,
          ...extraEnv,
        },
        encoding: 'utf8',
      },
      (err: any, stdout: string, stderr: string) => {
        resolve({
          code: err ? (err.code ?? err.status ?? 1) : 0,
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
        });
      }
    );
  });
}

beforeAll(async () => {
  const { hashPassword } = await import('../crypto/password.js');
  const { generateAccessToken } = await import('../auth/tokens.js');
  const { wrapDek } = await import('../crypto/kek.js');
  const { generateDek, encryptValue } = await import('../crypto/envelope.js');
  const oauthRoutes = (await import('../routes/oauth.routes.js')).default as any;
  const authRoutes = (await import('../routes/auth.routes.js')).default as any;
  const projectsRoutes = (await import('../routes/projects.routes.js')).default as any;
  const syncRoutes = (await import('../routes/sync.routes.js')).default as any;

  userId = crypto.randomUUID();
  webSessionId = crypto.randomUUID();
  projectId = crypto.randomUUID();
  envId = crypto.randomUUID();
  memberId = crypto.randomUUID();

  const passwordHash = await hashPassword('SyntheticPass123!');
  state.users.set(userId, {
    id: userId,
    email: 'cli-test@example.test',
    username: 'clitest',
    role: 'USER',
    passwordHash,
    actorRef: 'actor-cli-test',
  });
  state.webSessions.set(webSessionId, {
    id: webSessionId,
    userId,
    sessionToken: 'web-sess-hash',
    expiresAt: new Date(Date.now() + 3600_000),
  });
  webJwt = generateAccessToken(userId, 'web', { sessionId: webSessionId }, 'USER');

  const dek = generateDek();
  const wrappedDek = wrapDek(dek, projectId, 'v1');
  state.projects.set(projectId, {
    id: projectId,
    name: 'CLI Auth Project',
    slug: 'cli-auth-project',
    ownerId: 'other-owner',
    wrappedDek,
    kekVersion: 'v1',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  state.environments.set(envId, { id: envId, projectId, name: 'production', protected: true });
  state.members.set(memberId, { id: memberId, projectId, userId, role: 'DEVELOPER' });
  state.grants.add(`${memberId}:${envId}`);

  const secretId = crypto.randomUUID();
  const enc = encryptValue(dek, PLAINTEXT_SECRET, {
    projectId,
    environmentId: envId,
    secretId,
    key: 'API_KEY',
    version: 1,
  });
  dek.fill(0);
  state.secrets.set(secretId, {
    id: secretId,
    environmentId: envId,
    key: 'API_KEY',
    deletedAt: null,
    versions: [{ version: 1, ciphertext: enc.ciphertext, nonce: enc.nonce, authTag: enc.authTag, aad: enc.aad }],
  });

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/oauth', oauthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/projects', projectsRoutes);
  app.use('/api/sync', syncRoutes);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-cli-auth-'));
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  if (tmpHome) fs.rmSync(tmpHome, { recursive: true, force: true });
});

test('full device-code login, slow_down, replay prevention, expiry, auto-refresh, concurrent refresh, revocation, and logout', async () => {
  // 1. Device-code initiation
  const initRes = await fetch(`${baseUrl}/oauth/device/code`, { method: 'POST' });
  expect(initRes.status).toBe(200);
  const initData = await initRes.json() as any;
  expect(initData.expires_in).toBe(900);

  // 2. First poll -> pending; immediate second poll -> slow_down
  const poll1 = await fetch(`${baseUrl}/oauth/device/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: initData.device_code }),
  });
  expect(poll1.status).toBe(202);

  const pollSlow = await fetch(`${baseUrl}/oauth/device/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: initData.device_code }),
  });
  expect(pollSlow.status).toBe(200);
  expect((await pollSlow.json() as any).status).toBe('slow_down');

  // 3. Browser approval with web session + step-up password
  const approveRes = await fetch(`${baseUrl}/api/auth/device/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${webJwt}` },
    body: JSON.stringify({ userCode: initData.user_code, password: 'SyntheticPass123!' }),
  });
  expect(approveRes.status).toBe(200);

  // Reset lastPolledAt to avoid waiting 5s in test
  for (const dc of state.deviceCodes.values()) dc.lastPolledAt = null;

  // 4. Poll authorizes and issues 900s access JWT + refresh token
  const authPoll = await fetch(`${baseUrl}/oauth/device/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: initData.device_code }),
  });
  expect(authPoll.status).toBe(200);
  const authData = await authPoll.json() as any;
  expect(authData.status).toBe('authorized');
  expect(authData.expires_in).toBe(900);

  // Replay of burned device_code is rejected
  for (const dc of state.deviceCodes.values()) dc.lastPolledAt = null;
  const replayPoll = await fetch(`${baseUrl}/oauth/device/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: initData.device_code }),
  });
  expect(replayPoll.status).toBe(400);

  // 5. Expired device code is rejected
  const expInit = await (await fetch(`${baseUrl}/oauth/device/code`, { method: 'POST' })).json() as any;
  for (const dc of state.deviceCodes.values()) {
    if (dc.userCode === expInit.user_code) dc.expiresAt = new Date(Date.now() - 1000);
  }
  const expPoll = await fetch(`${baseUrl}/oauth/device/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: expInit.device_code }),
  });
  expect(expPoll.status).toBe(400);
  expect((await expPoll.json() as any).status).toBe('expired');

  // 6. Store expired access JWT + valid refresh token in CLI config/credentials; verify auto-refresh works!
  const credDir = path.join(tmpHome, '.cloak-env');
  fs.mkdirSync(credDir, { recursive: true });
  const device = [...state.cliDevices.values()][0];
  const expiredAccessJwt = jwt.sign(
    { userId, tokenType: 'cli', deviceId: device.id, role: 'USER' },
    process.env.JWT_SECRET!,
    { expiresIn: -10, issuer: 'cloak-env-api', audience: 'cloak-env-clients' }
  );
  fs.writeFileSync(path.join(credDir, 'config.json'), JSON.stringify({
    host: baseUrl,
    accessToken: expiredAccessJwt,
    refreshToken: authData.refresh_token,
  }));

  // Transient network interruption during refresh must NOT wipe credentials
  const netErr = await runCli(['project', 'list'], { CLOAK_ENV_HOST: 'http://127.0.0.1:1' });
  expect(netErr.code).not.toBe(0);
  expect(netErr.stdout + netErr.stderr).not.toContain(authData.refresh_token);

  // Now run CLI against real loopback server: triggers 401 -> auto-refresh -> succeeds!
  const listOk = await runCli(['project', 'list']);
  expect(listOk.code).toBe(0);
  expect(listOk.stdout).toContain('CLI Auth Project');

  // Read newly rotated credentials from credentials file (tokens migrated out of config.json)
  const credFile = JSON.parse(fs.readFileSync(path.join(credDir, 'credentials'), 'utf8'));
  expect(credFile.access_token).toBeTruthy();
  expect(credFile.access_token).not.toBe(expiredAccessJwt);
  expect(credFile.refresh_token).not.toBe(authData.refresh_token);

  // 7. Pull plaintext secret works while authorized, then fails immediately on grant/membership/device revocation
  const pullOk = await fetch(`${baseUrl}/api/sync/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credFile.access_token}` },
    body: JSON.stringify({ environmentId: envId }),
  });
  expect(pullOk.status).toBe(200);
  expect((await pullOk.json() as any).secrets.API_KEY).toBe(PLAINTEXT_SECRET);

  // Remove protected env grant -> immediate 403, no plaintext
  state.grants.delete(`${memberId}:${envId}`);
  const pullNoGrant = await fetch(`${baseUrl}/api/sync/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credFile.access_token}` },
    body: JSON.stringify({ environmentId: envId }),
  });
  expect(pullNoGrant.status).toBe(403);
  expect(await pullNoGrant.text()).not.toContain(PLAINTEXT_SECRET);

  // Restore grant, then test concurrent refresh -> only 1 succeeds, 2nd triggers reuse revocation
  state.grants.add(`${memberId}:${envId}`);
  const [r1, r2] = await Promise.all([
    fetch(`${baseUrl}/oauth/token/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: credFile.refresh_token }),
    }),
    fetch(`${baseUrl}/oauth/token/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: credFile.refresh_token }),
    }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  expect(statuses).toEqual([200, 401]);
  // Device was revoked due to reuse detection -> access token immediately rejected
  const pullRevoked = await fetch(`${baseUrl}/api/sync/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credFile.access_token}` },
    body: JSON.stringify({ environmentId: envId }),
  });
  expect(pullRevoked.status).toBe(401);

  // 8. CLI logout clears local credentials
  const logoutRes = await runCli(['auth', 'logout']);
  expect(logoutRes.code).toBe(0);
  const credAfterLogout = JSON.parse(fs.readFileSync(path.join(credDir, 'credentials'), 'utf8'));
  expect(credAfterLogout.access_token).toBeUndefined();
  expect(credAfterLogout.refresh_token).toBeUndefined();
}, 20000);
