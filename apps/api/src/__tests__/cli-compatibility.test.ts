import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';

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
  grants: new Set<string>(),
  secrets: new Map<string, any>(),
  auditLogs: [] as any[],
};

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
      const proj = state.projects.get(where?.OR?.[0]?.id) ??
        [...state.projects.values()].find((p) => p.slug === where?.OR?.[1]?.slug);
      if (!proj) return null;
      const uid = select?.members?.where?.userId;
      const members = [...state.members.values()].filter((m) => m.projectId === proj.id && (!uid || m.userId === uid));
      return { ...proj, members };
    },
    findUnique: async ({ where }: any) => state.projects.get(where.id) ?? null,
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
    findMany: async ({ where }: any) =>
      [...state.environments.values()]
        .filter((e) => e.projectId === where.projectId)
        .map((e) => ({ ...e, _count: { secrets: 1 } })),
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
let workDirA: string;
let workDirB: string;
let javaDir: string;
let cliToken: string;

const CLI_BIN = path.resolve(__dirname, '../../../../packages/cli/dist/index.js');

const EDGE_SECRETS: Record<string, string> = {
  SIMPLE_KEY: 'hello world',
  MULTILINE_KEY: 'line1\nline2',
  QUOTES_KEY: '"double" \'single\'',
  UNICODE_KEY: 'こんにちは 🔐',
  EMPTY_KEY: '',
  SPECIAL_KEY: '$VAR & | ; =',
  CONFLICT_KEY: 'managed-secret-wins',
  ENV_NAME: 'development',
};

function runCli(args: string[], cwd: string, extraEnv: Record<string, string> = {}): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI_BIN, ...args],
      {
        cwd,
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
  const { generateAccessToken } = await import('../auth/tokens.js');
  const { wrapDek } = await import('../crypto/kek.js');
  const { generateDek, encryptValue } = await import('../crypto/envelope.js');
  const projectsRoutes = (await import('../routes/projects.routes.js')).default as any;
  const syncRoutes = (await import('../routes/sync.routes.js')).default as any;

  const userId = crypto.randomUUID();
  const deviceId = crypto.randomUUID();
  state.users.set(userId, { id: userId, email: 'compat@example.test', username: 'compat', role: 'USER', actorRef: 'actor-compat' });
  state.cliDevices.set(deviceId, { id: deviceId, userId, revoked: false });
  cliToken = generateAccessToken(userId, 'cli', { deviceId }, 'USER');

  const projA = crypto.randomUUID();
  const projB = crypto.randomUUID();
  const dekA = generateDek();
  const dekB = generateDek();
  state.projects.set(projA, { id: projA, name: 'Project A', slug: 'project-a', ownerId: 'other', wrappedDek: wrapDek(dekA, projA, 'v1'), kekVersion: 'v1' });
  state.projects.set(projB, { id: projB, name: 'Project B', slug: 'project-b', ownerId: 'other', wrappedDek: wrapDek(dekB, projB, 'v1'), kekVersion: 'v1' });

  const memberA = crypto.randomUUID();
  const memberB = crypto.randomUUID();
  state.members.set(memberA, { id: memberA, projectId: projA, userId, role: 'DEVELOPER' });
  state.members.set(memberB, { id: memberB, projectId: projB, userId, role: 'DEVELOPER' });

  const envDev = crypto.randomUUID();
  const envStg = crypto.randomUUID();
  const envProd = crypto.randomUUID();
  const envB = crypto.randomUUID();
  state.environments.set(envDev, { id: envDev, projectId: projA, name: 'development', protected: false });
  state.environments.set(envStg, { id: envStg, projectId: projA, name: 'staging', protected: false });
  state.environments.set(envProd, { id: envProd, projectId: projA, name: 'production', protected: true });
  state.environments.set(envB, { id: envB, projectId: projB, name: 'development', protected: false });
  // Note: intentionally NO EnvironmentMemberGrant for envProd -> tests missing permission!

  const addSecrets = (projectId: string, environmentId: string, dek: Buffer, pairs: Record<string, string>) => {
    for (const [key, value] of Object.entries(pairs)) {
      const secretId = crypto.randomUUID();
      const enc = encryptValue(dek, value, { projectId, environmentId, secretId, key, version: 1 });
      state.secrets.set(secretId, {
        id: secretId,
        environmentId,
        key,
        deletedAt: null,
        versions: [{ version: 1, ciphertext: enc.ciphertext, nonce: enc.nonce, authTag: enc.authTag, aad: enc.aad }],
      });
    }
  };

  addSecrets(projA, envDev, dekA, EDGE_SECRETS);
  addSecrets(projA, envStg, dekA, { ENV_NAME: 'staging', PROJECT_TAG: 'A' });
  addSecrets(projA, envProd, dekA, { ENV_NAME: 'production', PROD_ONLY: 'restricted' });
  addSecrets(projB, envB, dekB, { ENV_NAME: 'project-b-dev', PROJECT_TAG: 'B' });
  dekA.fill(0);
  dekB.fill(0);

  const app = express();
  app.use(express.json());
  app.use('/api/projects', projectsRoutes);
  app.use('/api/sync', syncRoutes);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-compat-home-'));
  const credDir = path.join(tmpHome, '.cloak-env');
  fs.mkdirSync(credDir, { recursive: true });
  fs.writeFileSync(path.join(credDir, 'config.json'), JSON.stringify({ host: baseUrl, accessToken: cliToken }));

  workDirA = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-compat-a-'));
  fs.mkdirSync(path.join(workDirA, '.cloak-env'), { recursive: true });
  fs.writeFileSync(path.join(workDirA, '.cloak-env', 'config.json'), JSON.stringify({
    projectId: projA, projectName: 'Project A', environmentId: envDev, environmentName: 'development',
  }));

  workDirB = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-compat-b-'));
  fs.mkdirSync(path.join(workDirB, '.cloak-env'), { recursive: true });
  fs.writeFileSync(path.join(workDirB, '.cloak-env', 'config.json'), JSON.stringify({
    projectId: projB, projectName: 'Project B', environmentId: envB, environmentName: 'development',
  }));

  javaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-compat-java-'));
  fs.writeFileSync(path.join(javaDir, 'EnvCheck.java'), `
public class EnvCheck {
  public static void main(String[] args) {
    System.out.println(System.getenv("SIMPLE_KEY") + "|" + System.getenv("CONFLICT_KEY") + "|" + System.getenv("SPECIAL_KEY"));
    System.exit(13);
  }
}
`);
  execFileSync('javac', [path.join(javaDir, 'EnvCheck.java')]);
});

afterAll(async () => {
  server?.closeAllConnections?.();
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  for (const d of [tmpHome, workDirA, workDirB, javaDir]) {
    if (d) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test('Node.js runtime receives edge-case secrets, overrides conflicts, writes no .env, and propagates exit/signal', async () => {
  const res = await runCli(
    ['run', '--', process.execPath, '-e', 'console.log(JSON.stringify({s:process.env.SIMPLE_KEY,m:process.env.MULTILINE_KEY,q:process.env.QUOTES_KEY,u:process.env.UNICODE_KEY,e:process.env.EMPTY_KEY,sp:process.env.SPECIAL_KEY,c:process.env.CONFLICT_KEY})); process.exit(7);'],
    workDirA,
    { CONFLICT_KEY: 'parent-env-value' }
  );
  expect(res.code).toBe(7);
  const jsonLine = res.stdout.trim().split(/\r?\n/).pop()!;
  const parsed = JSON.parse(jsonLine);
  expect(parsed).toEqual({
    s: EDGE_SECRETS.SIMPLE_KEY,
    m: EDGE_SECRETS.MULTILINE_KEY,
    q: EDGE_SECRETS.QUOTES_KEY,
    u: EDGE_SECRETS.UNICODE_KEY,
    e: EDGE_SECRETS.EMPTY_KEY,
    sp: EDGE_SECRETS.SPECIAL_KEY,
    c: 'managed-secret-wins',
  });
  expect(fs.existsSync(path.join(workDirA, '.env'))).toBe(false);

  // Signal termination must propagate non-zero exit code
  const sigRes = await runCli(
    ['run', '--', process.execPath, '-e', 'process.kill(process.pid, "SIGTERM")'],
    workDirA
  );
  expect(sigRes.code).not.toBe(0);
});

test('Python 3.10 receives injected secrets and propagates exit code', async () => {
  const res = await runCli(
    ['run', '--', 'python', '-c', 'import os,json,sys; print(json.dumps({"s":os.environ["SIMPLE_KEY"],"m":os.environ["MULTILINE_KEY"],"u":os.environ["UNICODE_KEY"],"c":os.environ["CONFLICT_KEY"]})); sys.exit(11)'],
    workDirA,
    { CONFLICT_KEY: 'parent-env-value' }
  );
  expect(res.code).toBe(11);
  const parsed = JSON.parse(res.stdout.trim().split(/\r?\n/).pop()!);
  expect(parsed).toEqual({
    s: EDGE_SECRETS.SIMPLE_KEY,
    m: EDGE_SECRETS.MULTILINE_KEY,
    u: EDGE_SECRETS.UNICODE_KEY,
    c: 'managed-secret-wins',
  });
});

test('Java 17 receives injected secrets via System.getenv and propagates exit code', async () => {
  const res = await runCli(
    ['run', '--', 'java', '-cp', javaDir, 'EnvCheck'],
    workDirA,
    { CONFLICT_KEY: 'parent-env-value' }
  );
  expect(res.code).toBe(13);
  expect(res.stdout).toContain('hello world|managed-secret-wins|$VAR & | ; =');
});

const nativeShell = process.platform === 'win32' ? 'PowerShell' : 'POSIX sh';

test(`Native shell (${nativeShell}) receives injected secrets without creating .env`, async () => {
  // Exercise the actual native shell on this runner instead of requiring Windows PowerShell on Linux/macOS.
  const shellArgs = process.platform === 'win32'
    ? ['powershell.exe', '-NoProfile', '-Command', 'Write-Output "$env:SIMPLE_KEY|$env:CONFLICT_KEY"']
    : ['sh', '-c', 'printf "%s|%s\\n" "$SIMPLE_KEY" "$CONFLICT_KEY"'];
  const res = await runCli(
    ['run', '--', ...shellArgs],
    workDirA,
    { CONFLICT_KEY: 'parent-env-value' }
  );
  expect(res.code).toBe(0);
  expect(res.stdout).toContain('hello world|managed-secret-wins');
  expect(fs.existsSync(path.join(workDirA, '.env'))).toBe(false);
});

test('Environment selection, multi-project isolation, and missing permission failures', async () => {
  const stg = await runCli(
    ['run', '--env', 'staging', '--', process.execPath, '-e', 'console.log(process.env.ENV_NAME + "|" + process.env.PROJECT_TAG)'],
    workDirA
  );
  expect(stg.code).toBe(0);
  expect(stg.stdout).toContain('staging|A');

  const projBRes = await runCli(
    ['run', '--', process.execPath, '-e', 'console.log(process.env.ENV_NAME + "|" + process.env.PROJECT_TAG + "|" + (process.env.MULTILINE_KEY||"NONE"))'],
    workDirB
  );
  expect(projBRes.code).toBe(0);
  expect(projBRes.stdout).toContain('project-b-dev|B|NONE');

  // Protected production without grant must fail predictably and NOT run child
  const prodDenied = await runCli(
    ['run', '--env', 'production', '--', process.execPath, '-e', 'console.log("SHOULD_NOT_RUN")'],
    workDirA
  );
  expect(prodDenied.code).not.toBe(0);
  expect(prodDenied.stdout).not.toContain('SHOULD_NOT_RUN');

  // Unavailable environment fails predictably
  const badEnv = await runCli(
    ['run', '--env', 'nonexistent', '--', process.execPath, '-e', 'console.log("SHOULD_NOT_RUN")'],
    workDirA
  );
  expect(badEnv.code).not.toBe(0);
  expect(badEnv.stdout).not.toContain('SHOULD_NOT_RUN');
}, 15000);
