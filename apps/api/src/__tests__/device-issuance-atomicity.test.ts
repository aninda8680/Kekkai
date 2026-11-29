import { beforeAll, expect, test, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createHash } from 'node:crypto';

const rawCode = 'synthetic-approved-device-code';
const codeHash = createHash('sha256').update(rawCode).digest('hex');
const code = {
  id: 'code-1', deviceCodeHash: codeHash, burned: false, approved: true,
  userId: 'user-1', expiresAt: new Date(Date.now() + 60_000),
  lastPolledAt: null as Date | null, requestIp: null, requestDevice: 'test device', requestOs: 'test',
};
let failNextCredentialWrite = true;
const refreshTokens: unknown[] = [];
const devices: unknown[] = [];
const auditRows: unknown[] = [];

const mockDb: any = {
  deviceCode: {
    findUnique: async ({ where }: any) => where.deviceCodeHash === codeHash ? code : null,
    updateMany: async ({ data }: any) => {
      if ('lastPolledAt' in data) { code.lastPolledAt = data.lastPolledAt; return { count: 1 }; }
      if (code.burned) return { count: 0 };
      code.burned = true;
      return { count: 1 };
    },
  },
  refreshToken: {
    create: async ({ data }: any) => {
      if (failNextCredentialWrite) { failNextCredentialWrite = false; throw new Error('synthetic write failure'); }
      refreshTokens.push(data);
    },
  },
  cliDevice: { create: async ({ data }: any) => { devices.push(data); } },
  user: { findUnique: async () => ({ actorRef: 'actor-user-1' }) },
  auditLog: {
    findFirst: async () => null,
    create: async ({ data }: any) => { auditRows.push(data); },
  },
  $executeRaw: async () => 1,
  $transaction: async (callback: any) => {
    const oldBurned = code.burned;
    const oldRefreshLength = refreshTokens.length;
    const oldDeviceLength = devices.length;
    const oldAuditLength = auditRows.length;
    try { return await callback(mockDb); }
    catch (error) {
      code.burned = oldBurned;
      refreshTokens.length = oldRefreshLength;
      devices.length = oldDeviceLength;
      auditRows.length = oldAuditLength;
      throw error;
    }
  },
};
vi.mock('../db/prisma', () => ({ default: mockDb }));

let app: express.Express;
beforeAll(async () => {
  process.env.JWT_SECRET = 'synthetic-jwt-secret-32-characters-minimum';
  process.env.AUDIT_HMAC_KEY = 'synthetic-audit-hmac-key-32-characters-minimum';
  const { deviceCodePoll } = await import('../controllers/auth.controller.js');
  app = express();
  app.use(express.json());
  app.post('/device/token', deviceCodePoll);
});

test('failed issuance rolls back consumption; retry issues one complete credential set', async () => {
  const first = await request(app).post('/device/token').send({ device_code: rawCode });
  expect(first.status).toBe(503);
  expect(first.body).not.toHaveProperty('access_token');
  expect(code.burned).toBe(false);
  expect(refreshTokens).toHaveLength(0);
  expect(devices).toHaveLength(0);

  code.lastPolledAt = null;
  const second = await request(app).post('/device/token').send({ device_code: rawCode });
  expect(second.status).toBe(200);
  expect(second.body.status).toBe('authorized');
  expect(code.burned).toBe(true);
  expect(refreshTokens).toHaveLength(1);
  expect(devices).toHaveLength(1);
  expect(auditRows).toHaveLength(1);

  const replay = await request(app).post('/device/token').send({ device_code: rawCode });
  expect(replay.status).toBe(400);
  expect(refreshTokens).toHaveLength(1);
});
