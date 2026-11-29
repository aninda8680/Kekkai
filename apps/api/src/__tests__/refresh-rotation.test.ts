import { beforeAll, expect, test, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import crypto from 'node:crypto';

type Row = { id: string; tokenHash: string; userId: string; familyId: string; tokenType: string; used: boolean; expiresAt: Date };
const rows = new Map<string, Row>();
const devices = new Map<string, { id: string; userId: string; familyId: string; revoked: boolean }>();
const mockDb: any = {
  refreshToken: {
    findUnique: async ({ where }: any) => rows.get(where.tokenHash) ?? null,
    findMany: async ({ where }: any) => [...rows.values()].filter((r) => r.familyId === where.familyId),
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const row of rows.values()) {
        if (where.id && row.id !== where.id) continue;
        if (where.familyId && row.familyId !== where.familyId) continue;
        if (where.used !== undefined && row.used !== where.used) continue;
        if (where.expiresAt?.gt && row.expiresAt <= where.expiresAt.gt) continue;
        Object.assign(row, data); count++;
      }
      return { count };
    },
    create: async ({ data }: any) => {
      const row = { ...data, id: crypto.randomUUID(), used: false };
      rows.set(row.tokenHash, row);
      return row;
    },
  },
  cliDevice: {
    findFirst: async ({ where }: any) => [...devices.values()].find((d) => d.familyId === where.familyId && d.userId === where.userId && !d.revoked) ?? null,
    update: async ({ where, data }: any) => Object.assign(devices.get(where.id)!, data),
    updateMany: async ({ where, data }: any) => {
      for (const device of devices.values()) if (device.familyId === where.familyId) Object.assign(device, data);
      return { count: 1 };
    },
  },
  webSession: { findFirst: async () => null, deleteMany: async () => ({ count: 0 }) },
  user: { findUnique: async () => ({ role: 'USER' }) },
  auditLog: { create: async () => ({}) },
  $transaction: async (callback: any) => callback(mockDb),
};
vi.mock('../db/prisma', () => ({ default: mockDb }));

let app: express.Express;
beforeAll(async () => {
  process.env.JWT_SECRET = 'synthetic-jwt-secret-32-characters-minimum';
  const { refresh } = await import('../controllers/auth.controller.js');
  app = express();
  app.use(express.json());
  app.post('/refresh', refresh);
});

test('concurrent refresh grants one successor; replay revokes CLI device and family', async () => {
  const raw = 'synthetic-refresh-token';
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  const familyId = crypto.randomUUID();
  rows.set(hash, { id: crypto.randomUUID(), tokenHash: hash, userId: 'user-a', familyId,
    tokenType: 'cli', used: false, expiresAt: new Date(Date.now() + 60_000) });
  devices.set('device-a', { id: 'device-a', userId: 'user-a', familyId, revoked: false });

  const responses = await Promise.all([1, 2].map(() => request(app).post('/refresh').send({ refreshToken: raw })));
  expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
  expect(responses.filter((r) => r.status === 401)).toHaveLength(1);
  expect(devices.get('device-a')?.revoked).toBe(true);
  expect([...rows.values()].filter((r) => r.familyId === familyId).every((r) => r.used)).toBe(true);
});

test('web refresh without its session is denied without issuing a successor', async () => {
  const raw = 'synthetic-web-refresh-token';
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  const familyId = crypto.randomUUID();
  rows.set(hash, { id: crypto.randomUUID(), tokenHash: hash, userId: 'user-b', familyId,
    tokenType: 'web', used: false, expiresAt: new Date(Date.now() + 60_000) });
  const response = await request(app).post('/refresh').send({ refreshToken: raw });
  expect(response.status).toBe(401);
  expect([...rows.values()].filter((r) => r.familyId === familyId)).toHaveLength(1);
});
