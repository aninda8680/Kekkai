import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import prisma from '../db/prisma';
import { generateAccessToken, hashToken } from '../auth/tokens';
import crypto from 'node:crypto';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-at-least-32-characters-long';
process.env.MASTER_KEK = process.env.MASTER_KEK || 'a'.repeat(64);
process.env.NODE_ENV = 'test';

let app: any;

beforeAll(async () => {
  const mod = await import('../server.js');
  app = mod.default;
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createTestUser(email: string, role: 'USER' | 'SUPERADMIN' = 'USER') {
  const { hashPassword } = await import('../crypto/password.js');
  return prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword('TestPassword123!'),
      role,
      emailVerified: true,
    },
  });
}

async function createWebAccessToken(userId: string, role: 'USER' | 'SUPERADMIN') {
  const session = await prisma.webSession.create({
    data: {
      userId,
      sessionToken: hashToken(crypto.randomUUID()),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  return generateAccessToken(userId, 'web', { sessionId: session.id }, role);
}

describe('Superadmin Access Control & Admin API', () => {
  test('Unauthenticated access to /api/admin/stats returns 401', async () => {
    const res = await request(app).get('/api/admin/stats');
    expect(res.status).toBe(401);
  });

  test('Standard USER access to /api/admin/stats returns 403', async () => {
    const user = await createTestUser(`user-${Date.now()}@test.invalid`, 'USER');
    const token = await createWebAccessToken(user.id, 'USER');

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toContain('Superadmin privileges required');
  });

  test('SUPERADMIN access to /api/admin/stats returns 200 with stats', async () => {
    const admin = await createTestUser(`admin-${Date.now()}@test.invalid`, 'SUPERADMIN');
    const token = await createWebAccessToken(admin.id, 'SUPERADMIN');

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.stats).toBeDefined();
    expect(typeof res.body.stats.totalUsers).toBe('number');
  });

  test('SUPERADMIN can query users and promote a user to SUPERADMIN', async () => {
    const admin = await createTestUser(`super-${Date.now()}@test.invalid`, 'SUPERADMIN');
    const targetUser = await createTestUser(`target-${Date.now()}@test.invalid`, 'USER');
    const token = await createWebAccessToken(admin.id, 'SUPERADMIN');

    // 1. Get users list
    const listRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.users)).toBe(true);

    // 2. Promote targetUser to SUPERADMIN
    const promoteRes = await request(app)
      .patch(`/api/admin/users/${targetUser.id}/role`)
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'SUPERADMIN' });
    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.user.role).toBe('SUPERADMIN');

    // Verify in DB
    const freshUser = await prisma.user.findUnique({ where: { id: targetUser.id } });
    expect(freshUser?.role).toBe('SUPERADMIN');
  });

  test('SUPERADMIN cannot delete their own account from admin API', async () => {
    const admin = await createTestUser(`self-delete-${Date.now()}@test.invalid`, 'SUPERADMIN');
    const token = await createWebAccessToken(admin.id, 'SUPERADMIN');

    const res = await request(app)
      .delete(`/api/admin/users/${admin.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('cannot delete your own account');
  });

  test('SUPERADMIN can permanently delete a user from the database', async () => {
    const admin = await createTestUser(`admin-del-${Date.now()}@test.invalid`, 'SUPERADMIN');
    const victim = await createTestUser(`victim-${Date.now()}@test.invalid`, 'USER');
    const token = await createWebAccessToken(admin.id, 'SUPERADMIN');

    // Create a project owned by victim to verify cascade
    await prisma.project.create({
      data: {
        name: 'Victim Project',
        slug: `victim-proj-${Date.now()}`,
        ownerId: victim.id,
      },
    });

    const res = await request(app)
      .delete(`/api/admin/users/${victim.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.deletedUserId).toBe(victim.id);

    // Verify user is gone from DB
    const deletedUser = await prisma.user.findUnique({ where: { id: victim.id } });
    expect(deletedUser).toBeNull();

    // Verify owned project is gone from DB
    const ownedProjects = await prisma.project.findMany({ where: { ownerId: victim.id } });
    expect(ownedProjects.length).toBe(0);
  });
});
