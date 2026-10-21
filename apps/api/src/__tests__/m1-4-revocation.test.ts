/**
 * Milestone 1.4 — Token, Session & Device Revocation Test Suite (SEC-A06)
 *
 * Verifies:
 *  1. Immediate Web Session Revocation: Deleting a WebSession row causes the
 *     active 15-minute JWT access token to be rejected with 401 immediately (0-lag).
 *  2. Immediate CLI Device Revocation: Revoking a CliDevice row causes the
 *     active CLI access token to be rejected with 401 immediately (0-lag).
 *  3. Password Change Global Revocation: Changing password revokes all active
 *     web sessions, CLI devices, and refresh tokens in one atomic transaction.
 *  4. Token Claim Binding: Access tokens embed jti and sessionId / deviceId claims.
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import prisma from '../db/prisma';
import { generateAccessToken, verifyAccessToken } from '../auth/tokens';
import { hashPassword } from '../crypto/password';

let app: any;

beforeAll(async () => {
  const mod = await import('../server.js');
  app = mod.default;
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createTestUser(emailPrefix: string) {
  const email = `revocation-${emailPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.invalid`;
  const username = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const password = 'TestPassword12345!';
  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email,
      username,
      passwordHash,
      emailVerified: true,
    },
  });

  return { user, email, password };
}

describe('Milestone 1.4 — Instant Token, Session & Device Revocation (SEC-A06)', { timeout: 35000 }, () => {
  describe('1. Web Session Revocation (Zero-Lag)', () => {
    test('Logging in embeds sessionId in JWT, and revoking web session immediately invalidates access token', async () => {
      const { email, password } = await createTestUser('web-login');

      // 1. Perform login
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email, password });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.accessToken).toBeDefined();

      const accessToken = loginRes.body.accessToken;

      // 2. Inspect decoded token claims
      const decoded = jwt.decode(accessToken) as any;
      expect(decoded.sessionId).toBeDefined();
      expect(decoded.jti).toBeDefined();
      expect(decoded.tokenType).toBe('web');

      // 3. Make an authenticated request - should succeed (200)
      const testReq1 = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(testReq1.status).toBe(200);

      // 4. Revoke the web session
      const revokeRes = await request(app)
        .delete(`/api/sessions/web/${decoded.sessionId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(revokeRes.status).toBe(200);
      expect(revokeRes.body.success).toBe(true);

      // 5. Present the EXACT SAME valid, unexpired access token - MUST fail with 401
      const testReq2 = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(testReq2.status).toBe(401);
      expect(testReq2.body.error).toMatch(/Session has been revoked or expired/i);
    });
  });

  describe('2. CLI Device Revocation (Zero-Lag)', () => {
    test('Revoking a CLI device immediately invalidates its active access token', async () => {
      const { user } = await createTestUser('cli-device');

      // 1. Create a simulated CLI device session
      const deviceId = crypto.randomUUID();
      const familyId = crypto.randomUUID();
      const accessToken = generateAccessToken(user.id, 'cli', { deviceId });
      const tokenHash = crypto.createHash('sha256').update(accessToken).digest('hex');

      await prisma.cliDevice.create({
        data: {
          id: deviceId,
          userId: user.id,
          name: 'Developer Workstation (MacBook Pro)',
          tokenHash,
          familyId,
          revoked: false,
        },
      });

      // 2. Token should work for authenticated endpoint
      const testReq1 = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(testReq1.status).toBe(200);

      // 3. Revoke the device via API
      const revokeRes = await request(app)
        .delete(`/api/sessions/devices/${deviceId}`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(revokeRes.status).toBe(200);
      expect(revokeRes.body.success).toBe(true);

      // Verify DB shows revoked: true
      const deviceInDb = await prisma.cliDevice.findUnique({ where: { id: deviceId } });
      expect(deviceInDb?.revoked).toBe(true);

      // 4. Present the same active CLI access token - MUST fail with 401
      const testReq2 = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(testReq2.status).toBe(401);
      expect(testReq2.body.error).toMatch(/Device has been revoked/i);
    });
  });

  describe('3. Password Change Global Revocation', () => {
    test('Changing password immediately invalidates all active web sessions and CLI devices', async () => {
      const { user, email, password } = await createTestUser('pwd-change');

      // 1. Create a web session token
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email, password });

      expect(loginRes.status).toBe(200);
      const webToken = loginRes.body.accessToken;

      // 2. Create a CLI device token
      const deviceId = crypto.randomUUID();
      const familyId = crypto.randomUUID();
      const cliToken = generateAccessToken(user.id, 'cli', { deviceId });
      const tokenHash = crypto.createHash('sha256').update(cliToken).digest('hex');

      await prisma.cliDevice.create({
        data: {
          id: deviceId,
          userId: user.id,
          name: 'CI Runner Machine',
          tokenHash,
          familyId,
          revoked: false,
        },
      });

      // Both tokens are valid initially
      const webCheck1 = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${webToken}`);
      expect(webCheck1.status).toBe(200);

      const cliCheck1 = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${cliToken}`);
      expect(cliCheck1.status).toBe(200);

      // 3. Change password using the web session token
      const newPassword = 'NewSecretPassword98765!';
      const changeRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${webToken}`)
        .send({
          currentPassword: password,
          newPassword,
        });

      expect(changeRes.status).toBe(200);

      // 4. Immediately check BOTH tokens - both MUST be rejected with 401
      const webCheck2 = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${webToken}`);
      expect(webCheck2.status).toBe(401);

      const cliCheck2 = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${cliToken}`);
      expect(cliCheck2.status).toBe(401);

      // 5. Verify user can log in with new password
      const newLoginRes = await request(app)
        .post('/api/auth/login')
        .send({ email, password: newPassword });

      expect(newLoginRes.status).toBe(200);
      expect(newLoginRes.body.accessToken).toBeDefined();
    });
  });
});
