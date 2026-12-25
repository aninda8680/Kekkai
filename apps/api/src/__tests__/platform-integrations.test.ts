import { randomUUID } from 'node:crypto';
import type { Application } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import prisma from '../db/prisma';
import { decryptWithAad } from '../crypto/envelope';
import { getOrCreateProjectDek } from '../crypto/project-dek';
import * as audit from '../middleware/audit';
import { integrationTokenAad } from '../services/integrations/credentials';
import { issueTestAccessToken } from './auth-fixtures';

const PROVIDER_TOKEN = 'provider-credential-canary!';
const SECRET_VALUE = 'application-secret-canary!';
const echo = `${PROVIDER_TOKEN} ${SECRET_VALUE}`;
const key = 'INTEGRATION_TEST_KEY';
const actors = ['owner', 'admin', 'developer', 'viewer', 'outsider'] as const;
type Actor = (typeof actors)[number];
const userIds = {} as Record<Actor, string>;
const tokens = {} as Record<Actor, string>;
let app: Application;
let projectId: string;
let otherProjectId: string;
let sourceId: string;
let targetId: string;
let otherEnvironmentId: string;
let cliToken: string;
let base: string;

beforeAll(async () => {
  const server = await import('../server.js');
  app = server.default as unknown as Application;
  for (const role of actors) {
    const user = await prisma.user.create({
      data: { email: `integration-${role}-${randomUUID()}@test.invalid`, passwordHash: 'unused' },
    });
    userIds[role] = user.id;
    tokens[role] = await issueTestAccessToken(prisma, user.id, 'web');
  }
  cliToken = await issueTestAccessToken(prisma, userIds.developer, 'cli');

  const project = await prisma.project.create({
    data: {
      name: 'Integration test', slug: `integration-${randomUUID()}`, ownerId: userIds.owner,
      environments: { create: [{ name: 'source' }, { name: 'target' }] },
      members: { create: [
        { userId: userIds.admin, role: 'ADMIN' },
        { userId: userIds.developer, role: 'DEVELOPER' },
        { userId: userIds.viewer, role: 'VIEWER' },
      ] },
    },
    include: { environments: true },
  });
  projectId = project.id;
  sourceId = project.environments.find(({ name }) => name === 'source')!.id;
  targetId = project.environments.find(({ name }) => name === 'target')!.id;
  const otherProject = await prisma.project.create({
    data: {
      name: 'Other integration test', slug: `integration-${randomUUID()}`, ownerId: userIds.outsider,
      environments: { create: [{ name: 'other' }] },
    },
    include: { environments: true },
  });
  otherProjectId = otherProject.id;
  otherEnvironmentId = otherProject.environments[0].id;
  base = `/api/projects/${projectId}/integrations`;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { projectId: { in: [projectId, otherProjectId].filter(Boolean) } } });
  await prisma.project.deleteMany({ where: { id: { in: [projectId, otherProjectId].filter(Boolean) } } });
  await prisma.cliDevice.deleteMany({ where: { userId: { in: Object.values(userIds) } } });
  await prisma.user.deleteMany({ where: { id: { in: Object.values(userIds) } } });
  await prisma.$disconnect();
});

const auth = (actor: Actor) => `Bearer ${tokens[actor]}`;
function config(environmentId = sourceId) {
  return {
    provider: 'render', externalProjectId: `srv-${randomUUID()}`, environmentId,
    name: 'Test connection', token: PROVIDER_TOKEN, autoSync: false, pruneMissing: false,
  };
}

function expectSafe(text: string) {
  expect(text.includes(PROVIDER_TOKEN) || text.includes(SECRET_VALUE)).toBe(false);
}

async function connect(actor: Actor = 'owner', data = config()) {
  const result = await request(app).post(base).set('Authorization', auth(actor)).send(data);
  expectSafe(result.text);
  expect(result.status).toBe(201);
  return result.body.id as string;
}

function secretPath(environmentId: string) {
  return `/api/projects/${projectId}/environments/${environmentId}/secrets`;
}

function uploadSecret(environmentId: string, value: string, actor: Actor = 'owner') {
  return request(app).post(secretPath(environmentId)).set('Authorization', auth(actor))
    .send({ environmentId, key, value });
}

test('only project owners and admins can manage and trigger integrations', async () => {
  const fetch = vi.fn().mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const id = await connect();
  for (const actor of ['developer', 'viewer', 'outsider'] as const) {
    const authorization = auth(actor);
    const results = await Promise.all([
      request(app).get(base).set('Authorization', authorization),
      request(app).post(base).set('Authorization', authorization).send(config()),
      request(app).post(`${base}/${id}/sync`).set('Authorization', authorization),
      request(app).patch(`${base}/${id}`).set('Authorization', authorization).send({ autoSync: true }),
      request(app).delete(`${base}/${id}`).set('Authorization', authorization),
    ]);
    expect(results.map(({ status }) => status)).toEqual([403, 403, 403, 403, 403]);
  }
  expect(fetch).toHaveBeenCalledTimes(1);

  const adminId = await connect('admin');
  const list = await request(app).get(base).set('Authorization', auth('admin'));
  expect(list.status).toBe(200);
  expect(list.body.map((row: { id: string }) => row.id).sort()).toEqual([id, adminId].sort());
  expectSafe(list.text);
  const patch = await request(app).patch(`${base}/${id}`).set('Authorization', auth('admin')).send({ pruneMissing: true });
  expect(patch.status).toBe(200);
  expect(patch.body.pruneMissing).toBe(true);
  expectSafe(patch.text);
  const manual = await request(app).post(`${base}/${id}/sync`).set('Authorization', auth('admin'));
  expect(manual.status).toBe(200);
  expect(manual.body.status).toBe('SYNCED');
  expectSafe(manual.text);
  expect((await request(app).delete(`${base}/${id}`).set('Authorization', auth('admin'))).status).toBe(204);
  expect((await request(app).delete(`${base}/${adminId}`).set('Authorization', auth('owner'))).status).toBe(204);
});

test('integration IDs and source environments are scoped to their project', async () => {
  const fetch = vi.fn().mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const id = await connect();
  const otherBase = `/api/projects/${otherProjectId}/integrations`;
  const authorization = auth('outsider');
  const results = await Promise.all([
    request(app).post(`${otherBase}/${id}/sync`).set('Authorization', authorization),
    request(app).patch(`${otherBase}/${id}`).set('Authorization', authorization).send({ autoSync: true }),
    request(app).delete(`${otherBase}/${id}`).set('Authorization', authorization),
    request(app).post(base).set('Authorization', auth('owner')).send(config(otherEnvironmentId)),
  ]);
  expect(results.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
  const list = await request(app).get(otherBase).set('Authorization', authorization);
  expect(list.body).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect((await request(app).delete(`${base}/${id}`).set('Authorization', auth('owner'))).status).toBe(204);
});

test('credential ciphertext binds its context and audit commits before the provider sees plaintext', async () => {
  let id: string;
  let auditCommitted = false;
  let outboundFound = false;
  vi.stubGlobal('fetch', vi.fn(async (_url: URL, init: RequestInit) => {
    if (init.method === 'PUT') {
      auditCommitted = (await prisma.auditLog.count({ where: { resourceId: id, action: 'INTEGRATION_SYNC_STARTED' } })) === 1;
      outboundFound = JSON.parse(String(init.body)).value === SECRET_VALUE &&
        (init.headers as Record<string, string>).Authorization === `Bearer ${PROVIDER_TOKEN}`;
    }
    return new Response(null, { status: 204 });
  }));
  id = await connect();
  const stored = await prisma.platformIntegration.findUniqueOrThrow({ where: { id } });
  expectSafe(JSON.stringify(stored));
  const dek = await getOrCreateProjectDek(projectId);
  try {
    const blob = { ciphertext: stored.encryptedToken, nonce: stored.tokenNonce, authTag: stored.tokenAuthTag };
    expect(() => decryptWithAad(dek, blob, integrationTokenAad({ ...stored, environmentId: targetId }))).toThrow();
    expect(() => decryptWithAad(dek, blob, integrationTokenAad({ ...stored, provider: 'vercel' }))).toThrow();
    expect(decryptWithAad(dek, blob, integrationTokenAad(stored)) === PROVIDER_TOKEN).toBe(true);
  } finally {
    dek.fill(0);
  }
  const uploaded = await uploadSecret(sourceId, SECRET_VALUE);
  expect(uploaded.status).toBe(201);
  const synced = await request(app).post(`${base}/${id}/sync`).set('Authorization', auth('owner'));
  expect(synced.status).toBe(200);
  expect(synced.body).toEqual({ status: 'SYNCED', syncedCount: 1, lastSyncedAt: expect.any(String) });
  expect(outboundFound).toBe(true);
  expect(auditCommitted).toBe(true);
  expectSafe(synced.text);
  const list = await request(app).get(base).set('Authorization', auth('owner'));
  expectSafe(list.text);
  for (const field of ['encryptedToken', 'tokenNonce', 'tokenAuthTag', 'tokenAad', 'kekVersion']) {
    expect(list.body[0]).not.toHaveProperty(field);
  }
  const auditRows = await prisma.auditLog.findMany({ where: { resourceId: id } });
  expect(auditRows.map(({ action }) => action).sort()).toEqual(['INTEGRATION_CREATED', 'INTEGRATION_SYNCED', 'INTEGRATION_SYNC_STARTED'].sort());
  expectSafe(JSON.stringify(auditRows));
  await prisma.secret.delete({ where: { id: uploaded.body.id } });
  expect((await request(app).delete(`${base}/${id}`).set('Authorization', auth('owner'))).status).toBe(204);
});

test('audit failure prevents outbound sync and provider failures stay out of responses, audit, stdout and stderr', async () => {
  const uploaded = await uploadSecret(sourceId, SECRET_VALUE);
  expect(uploaded.status).toBe(201);
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(echo, { status: 500 }));
  vi.stubGlobal('fetch', fetch);
  const output: string[] = [];
  const capture = (chunk: unknown) => { output.push(String(chunk)); return true; };
  vi.spyOn(process.stdout, 'write').mockImplementation(capture);
  vi.spyOn(process.stderr, 'write').mockImplementation(capture);
  for (const method of ['log', 'warn', 'error', 'info'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { output.push(args.map(String).join(' ')); });
  }
  const id = await connect();
  const sync = () => request(app).post(`${base}/${id}/sync`).set('Authorization', auth('owner'));
  const auditSpy = vi.spyOn(audit, 'writeAuditLogTransactional').mockRejectedValueOnce(new Error(echo));
  const denied = await sync();
  expect(auditSpy).toHaveBeenCalled();
  auditSpy.mockRestore();
  expect(denied.body.status).toBe('ERROR');
  expect(fetch).toHaveBeenCalledTimes(1);
  const failed = await sync();
  expect(failed.body.status).toBe('ERROR');
  expect(fetch).toHaveBeenCalledTimes(2);

  const malformed = await request(app).post(base).set('Authorization', auth('owner'))
    .set('Content-Type', 'application/json').send(echo);
  expect(malformed.status).toBe(400);
  const list = await request(app).get(base).set('Authorization', auth('owner'));
  expect(list.body.find((row: { id: string }) => row.id === id).lastSyncError).toBe('Provider returned HTTP 500.');
  for (const response of [denied, failed, malformed, list]) expectSafe(response.text);
  expectSafe(JSON.stringify(await prisma.auditLog.findMany({ where: { projectId } })));
  expectSafe(output.join('\n'));
  await prisma.secret.delete({ where: { id: uploaded.body.id } });
  expect((await request(app).delete(`${base}/${id}`).set('Authorization', auth('owner'))).status).toBe(204);
});

test('auto-sync runs after committed mutations, excludes dry runs, and contains provider outages', async () => {
  const remote = new Map<string, string>();
  let providerDown = false;
  vi.stubGlobal('fetch', vi.fn(async (url: URL, init: RequestInit) => {
    if (init.method !== 'GET' && providerDown) return new Response(echo, { status: 503 });
    const variable = url.pathname.split('/').at(-1)!;
    if (init.method === 'PUT') remote.set(variable, JSON.parse(String(init.body)).value);
    if (init.method === 'DELETE') remote.delete(variable);
    return new Response(null, { status: 204 });
  }));
  const source = await uploadSecret(sourceId, SECRET_VALUE);
  expect(source.status).toBe(201);
  const id = await connect('owner', { ...config(targetId), autoSync: true, pruneMissing: true });
  const path = secretPath(targetId);
  const developer = auth('developer');
  const waitForSync = async (count: number) => {
    await vi.waitFor(async () => {
      expect(await prisma.auditLog.count({ where: { resourceId: id, action: 'INTEGRATION_SYNCED' } })).toBe(count);
    }, { timeout: 5000 });
  };
  const first = await uploadSecret(targetId, 'first', 'developer');
  expect(first.status).toBe(201);
  const secretId = first.body.id;
  await waitForSync(1);
  expect(remote.get(key) === 'first').toBe(true);

  providerDown = true;
  expect((await uploadSecret(targetId, 'second', 'developer')).status).toBe(200);
  await vi.waitFor(async () => {
    const state = await prisma.platformIntegration.findUniqueOrThrow({ where: { id } });
    expect(state.lastSyncStatus).toBe('ERROR');
  }, { timeout: 5000 });
  providerDown = false;

  const rollback = await request(app).post(`${path}/${secretId}/rollback`).set('Authorization', developer).send({ version: 1 });
  expect(rollback.status).toBe(200);
  await waitForSync(2);
  expect(remote.get(key) === 'first').toBe(true);
  expect((await request(app).delete(`${path}/${secretId}`).set('Authorization', developer)).status).toBe(200);
  await waitForSync(3);
  expect(remote.has(key)).toBe(false);
  expect((await request(app).post(`${path}/${key}/restore`).set('Authorization', developer)).status).toBe(200);
  await waitForSync(4);
  expect(remote.get(key) === 'first').toBe(true);

  const cliPush = (value: string, dryRun: boolean) => request(app).post('/api/sync/push').set('Authorization', `Bearer ${cliToken}`)
    .send({ environmentId: targetId, secrets: [{ key, value }], dryRun });
  expect((await cliPush('dry-run', true)).status).toBe(200);
  expect((await cliPush('first', false)).status).toBe(200);
  expect((await cliPush('pushed', false)).status).toBe(200);
  await waitForSync(5);
  expect(remote.get(key) === 'pushed').toBe(true);

  const cloned = await request(app).post(`/api/projects/${projectId}/environments/${sourceId}/clone`)
    .set('Authorization', auth('owner')).send({ targetEnvId: targetId });
  expect(cloned.status).toBe(200);
  await waitForSync(6);
  expect(remote.get(key) === SECRET_VALUE).toBe(true);
  expect((await request(app).delete(`${base}/${id}`).set('Authorization', auth('owner'))).status).toBe(204);
}, 25_000);
