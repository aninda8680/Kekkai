import { describe, test, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import prisma from '../db/prisma';
import { issueTestAccessToken } from './auth-fixtures';
import { hashPassword } from '../crypto/password';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-at-least-32-characters-long';
process.env.MASTER_KEK = process.env.MASTER_KEK || 'a'.repeat(64);
process.env.NODE_ENV = 'test';

let app: any;

describe('POST /api/auth/verify-password (Step-up authentication)', () => {
  let userId: string;
  let userToken: string;
  const correctPassword = 'SecurePassword123!';

  beforeAll(async () => {
    const mod = await import('../server.js');
    app = mod.default;
    await prisma.$connect();

    const passwordHash = await hashPassword(correctPassword);
    const user = await prisma.user.create({
      data: {
        email: `verify-pwd-${Date.now()}@test.invalid`,
        passwordHash,
        emailVerified: true,
      },
    });
    userId = user.id;
    userToken = await issueTestAccessToken(prisma, userId, 'cli');
  });

  afterAll(async () => {
    if (userId) {
      await prisma.auditLog.deleteMany({ where: { userId } });
      await prisma.cliDevice.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  test('Rejects request without authorization header', async () => {
    const res = await request(app)
      .post('/api/auth/verify-password')
      .send({ password: correctPassword });

    expect(res.status).toBe(401);
  });

  test('Rejects request with empty password', async () => {
    const res = await request(app)
      .post('/api/auth/verify-password')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ password: '' });

    expect(res.status).toBe(400);
  });

  test('Rejects incorrect password and creates audit log', async () => {
    const res = await request(app)
      .post('/api/auth/verify-password')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ password: 'WrongPassword999!' });

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('Incorrect account password');

    await vi.waitFor(async () => {
      const audit = await prisma.auditLog.findFirst({
        where: { userId, action: 'PASSWORD_VERIFICATION_FAILED' },
      });
      expect(audit).not.toBeNull();
    });
  });

  test('Approves correct password and creates audit log', async () => {
    const res = await request(app)
      .post('/api/auth/verify-password')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ password: correctPassword });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    await vi.waitFor(async () => {
      const audit = await prisma.auditLog.findFirst({
        where: { userId, action: 'PASSWORD_VERIFICATION_SUCCESS' },
      });
      expect(audit).not.toBeNull();
    });
  });
});
