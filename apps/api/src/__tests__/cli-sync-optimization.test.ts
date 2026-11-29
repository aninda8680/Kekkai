import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'synthetic-jwt-secret-32-characters-minimum';
process.env.MASTER_KEK = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.AUDIT_HMAC_KEY = 'synthetic-audit-hmac-key-32-characters-minimum';
process.env.DATABASE_URL = 'postgresql://user:pass@127.0.0.1:5432/synthetic';

const state = {
  users: new Map<string, any>(),
  cliDevices: new Map<string, any>(),
  projects: new Map<string, any>(),
  environments: new Map<string, any>(),
  members: new Map<string, any>(),
  secrets: new Map<string, any>(),
  auditLogs: [] as any[],
};

const requestLog: { method: string; path: string; dryRun?: boolean }[] = [];

const mockDb: any = {
  $executeRaw: async () => 1,
  $transaction: async (cb: any) => (Array.isArray(cb) ? Promise.all(cb) : cb(mockDb)),
  user: {
    findUnique: async ({ where }: any) => state.users.get(where.id) ?? null,
  },
  cliDevice: {
    findUnique: async ({ where }: any) => state.cliDevices.get(where.id) ?? null,
  },
  project: {
    findFirst: async ({ where, select }: any) => {
      const proj = state.projects.get(where?.OR?.[0]?.id);
      if (!proj) return null;
      const uid = select?.members?.where?.userId;
      const members = [...state.members.values()].filter((m) => m.projectId === proj.id && (!uid || m.userId === uid));
      return { ...proj, members };
    },
    findUnique: async ({ where }: any) => state.projects.get(where.id) ?? null,
  },
  environment: {
    findUnique: async ({ where, select }: any) => {
      const env = state.environments.get(where.id);
      if (!env) return null;
      const proj = state.projects.get(env.projectId);
      const uid = select?.project?.select?.members?.where?.userId;
      const members = [...state.members.values()]
        .filter((m) => m.projectId === env.projectId && (!uid || m.userId === uid))
        .map((m) => ({ ...m, environmentGrants: [] }));
      return { ...env, project: { ...proj, members } };
    },
    findMany: async ({ where }: any) =>
      [...state.environments.values()].filter((e) => e.projectId === where.projectId).map((e) => ({ ...e, _count: { secrets: 1 } })),
  },
  secret: {
    findMany: async ({ where }: any) =>
      [...state.secrets.values()].filter((s) =>
        s.environmentId === where.environmentId &&
        (where.deletedAt === undefined || s.deletedAt === where.deletedAt)
      ),
    createMany: async ({ data }: any) => {
      for (const row of data) {
        state.secrets.set(row.id, { ...row, deletedAt: null, versions: [] });
      }
      return { count: data.length };
    },
    update: async ({ where, data }: any) => {
      const s = state.secrets.get(where.id);
      if (!s) throw new Error('Not found');
      Object.assign(s, data);
      return s;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const id of where.id?.in || []) {
        const s = state.secrets.get(id);
        if (s) { Object.assign(s, data); count++; }
      }
      return { count };
    },
  },
  secretVersion: {
    createMany: async ({ data }: any) => {
      for (const v of data) {
        const s = state.secrets.get(v.secretId);
        if (s) s.versions.unshift(v);
      }
      return { count: data.length };
    },
    create: async ({ data }: any) => {
      const s = state.secrets.get(data.secretId);
      if (s) s.versions.unshift(data);
      return data;
    },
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
let workDir: string;
let projectId: string;
let envId: string;
let devToken: string;
let viewerToken: string;

const CLI_BIN = path.resolve(__dirname, '../../../../packages/cli/dist/index.js');

function runCli(args: string[], extraEnv: Record<string, string> = {}): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI_BIN, ...args],
      {
        cwd: workDir,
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
        resolve({ code: err ? (err.code ?? err.status ?? 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || '') });
      }
    );
  });
}

beforeAll(async () => {
  const { hashPassword } = await import('../crypto/password.js');
  const { generateAccessToken } = await import('../auth/tokens.js');
  const { wrapDek } = await import('../crypto/kek.js');
  const { generateDek, encryptValue } = await import('../crypto/envelope.js');
  const authRoutes = (await import('../routes/auth.routes.js')).default as any;
  const projectsRoutes = (await import('../routes/projects.routes.js')).default as any;
  const syncRoutes = (await import('../routes/sync.routes.js')).default as any;

  const devId = crypto.randomUUID();
  const viewerId = crypto.randomUUID();
  const devDevice = crypto.randomUUID();
  const viewerDevice = crypto.randomUUID();
  const pwHash = await hashPassword('SyntheticPass123!');

  state.users.set(devId, { id: devId, email: 'dev@example.test', username: 'dev', role: 'USER', passwordHash: pwHash, actorRef: 'actor-dev' });
  state.users.set(viewerId, { id: viewerId, email: 'viewer@example.test', username: 'viewer', role: 'USER', passwordHash: pwHash, actorRef: 'actor-viewer' });
  state.cliDevices.set(devDevice, { id: devDevice, userId: devId, revoked: false });
  state.cliDevices.set(viewerDevice, { id: viewerDevice, userId: viewerId, revoked: false });

  devToken = generateAccessToken(devId, 'cli', { deviceId: devDevice }, 'USER');
  viewerToken = generateAccessToken(viewerId, 'cli', { deviceId: viewerDevice }, 'USER');

  projectId = crypto.randomUUID();
  envId = crypto.randomUUID();
  const dek = generateDek();
  state.projects.set(projectId, {
    id: projectId, name: 'Sync Opt Project', slug: 'sync-opt', ownerId: 'other',
    wrappedDek: wrapDek(dek, projectId, 'v1'), kekVersion: 'v1',
  });
  state.environments.set(envId, { id: envId, projectId, name: 'development', protected: false });
  state.members.set(crypto.randomUUID(), { id: 'm-dev', projectId, userId: devId, role: 'DEVELOPER' });
  state.members.set(crypto.randomUUID(), { id: 'm-view', projectId, userId: viewerId, role: 'VIEWER' });

  const seed = (key: string, value: string) => {
    const id = crypto.randomUUID();
    const enc = encryptValue(dek, value, { projectId, environmentId: envId, secretId: id, key, version: 1 });
    state.secrets.set(id, {
      id, environmentId: envId, key, deletedAt: null,
      versions: [{ version: 1, ciphertext: enc.ciphertext, nonce: enc.nonce, authTag: enc.authTag, aad: enc.aad }],
    });
  };
  seed('UNCHANGED_KEY', 'same-value');
  seed('MODIFIED_KEY', 'old-value');
  seed('DELETED_KEY', 'will-be-pruned');
  dek.fill(0);

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    requestLog.push({ method: req.method, path: req.path, dryRun: req.body?.dryRun });
    next();
  });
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

  tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-sync-home-'));
  fs.mkdirSync(path.join(tmpHome, '.cloak-env'), { recursive: true });
  fs.writeFileSync(path.join(tmpHome, '.cloak-env', 'config.json'), JSON.stringify({ host: baseUrl, accessToken: devToken }));

  workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-sync-work-'));
  fs.mkdirSync(path.join(workDir, '.cloak-env'), { recursive: true });
  fs.writeFileSync(path.join(workDir, '.cloak-env', 'config.json'), JSON.stringify({
    projectId, projectName: 'Sync Opt Project', environmentId: envId, environmentName: 'development', vaultRevision: '3.3',
  }));
});

afterAll(async () => {
  server?.closeAllConnections?.();
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  for (const d of [tmpHome, workDir]) {
    if (d) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test('CLI push eliminates pre-pull, preserves diff/prune/retry, and enforces revision conflict and RBAC', async () => {
  fs.writeFileSync(path.join(workDir, '.env'), 'UNCHANGED_KEY=same-value\nMODIFIED_KEY=new-value\nADDED_KEY=fresh-value\n');

  // 1. Interrupted push (wrong password) must NOT mutate DB or write SYNC_PUSH audit
  requestLog.length = 0;
  const auditBefore = state.auditLogs.length;
  const failedPush = await runCli(['push', '--yes', '--prune', '--password', 'WrongPass!']);
  expect(failedPush.code).not.toBe(0);
  expect(state.auditLogs.filter((a) => a.action === 'SYNC_PUSH').length).toBe(0);
  expect(requestLog.filter((r) => r.path === '/api/sync/pull')).toHaveLength(0);
  expect(requestLog.filter((r) => r.path === '/api/sync/push' && r.dryRun === true)).toHaveLength(1);
  expect(requestLog.filter((r) => r.path === '/api/sync/push' && !r.dryRun)).toHaveLength(0);
  expect(state.auditLogs.length).toBeGreaterThanOrEqual(auditBefore);

  // 2. Successful push with --prune: 0 /sync/pull, 1 dryRun push, 1 verify-password, 1 commit push
  requestLog.length = 0;
  const okPush = await runCli(['push', '--yes', '--prune', '--password', 'SyntheticPass123!']);
  expect(okPush.code).toBe(0);
  expect(requestLog.filter((r) => r.path === '/api/sync/pull')).toHaveLength(0);
  expect(requestLog.filter((r) => r.path === '/api/sync/push' && r.dryRun === true)).toHaveLength(1);
  expect(requestLog.filter((r) => r.path === '/api/sync/push' && !r.dryRun)).toHaveLength(1);
  expect(state.auditLogs.filter((a) => a.action === 'SYNC_PUSH')).toHaveLength(1);

  // Verify deleted key is soft-deleted and unchanged key stayed v1
  const byKey = new Map([...state.secrets.values()].map((s) => [s.key, s]));
  expect(byKey.get('UNCHANGED_KEY').versions[0].version).toBe(1);
  expect(byKey.get('MODIFIED_KEY').versions[0].version).toBe(2);
  expect(byKey.get('ADDED_KEY').versions[0].version).toBe(1);
  expect(byKey.get('DELETED_KEY').deletedAt).not.toBeNull();

  // 3. No-op push when already in sync: only 1 dryRun push, 0 verify-password, 0 commit push
  requestLog.length = 0;
  const noopPush = await runCli(['push', '--yes', '--prune', '--password', 'SyntheticPass123!']);
  expect(noopPush.code).toBe(0);
  expect(requestLog.filter((r) => r.path === '/api/sync/push')).toHaveLength(1);
  expect(requestLog.filter((r) => r.path === '/api/auth/verify-password')).toHaveLength(0);

  // 4. Stale expectedRevision returns 409 Conflict (concurrent update protection)
  const conflictRes = await fetch(`${baseUrl}/api/sync/push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
    body: JSON.stringify({
      environmentId: envId,
      secrets: [{ key: 'MODIFIED_KEY', value: 'stale-overwrite' }],
      expectedRevision: '3.3',
    }),
  });
  expect(conflictRes.status).toBe(409);

  // 5. VIEWER cannot dry-run or push (403)
  const viewerRes = await fetch(`${baseUrl}/api/sync/push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
    body: JSON.stringify({
      environmentId: envId,
      secrets: [{ key: 'HACK', value: '1' }],
      dryRun: true,
    }),
  });
  expect(viewerRes.status).toBe(403);
}, 15000);
