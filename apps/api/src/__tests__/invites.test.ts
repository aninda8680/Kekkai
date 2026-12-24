/**
 * Team Invites & Member Management integration tests — Phase 1.
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import prisma from '../db/prisma';
import { issueTestAccessToken } from './auth-fixtures';
import { hashInviteToken } from '../services/invites.service';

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

async function createTestUser(emailPrefix: string) {
  const { hashPassword } = await import('../crypto/password.js');
  return prisma.user.create({
    data: {
      email: `${emailPrefix}-${Date.now()}-${Math.random().toString(36).substring(7)}@test.invalid`,
      username: `${emailPrefix}_${Date.now()}`,
      passwordHash: await hashPassword('TestPassword12345!'),
      emailVerified: true,
    },
  });
}

async function createTestProject(ownerId: string) {
  const timestamp = Date.now();
  const slug = `test-invite-project-${timestamp}-${Math.random().toString(36).substring(7)}`;
  const project = await prisma.project.create({
    data: {
      name: `Invite Test Project ${timestamp}`,
      slug,
      ownerId,
      environments: {
        create: [
          { name: 'development', protected: false },
          { name: 'production', protected: true },
        ],
      },
    },
    include: { environments: true },
  });

  await prisma.projectMember.create({
    data: {
      projectId: project.id,
      userId: ownerId,
      role: 'OWNER',
    },
  });

  return project;
}

describe('Phase 1 — Team Invites & Member Management', { timeout: 30000 }, () => {
  let ownerUser: any;
  let ownerToken: string;
  let project: any;
  let inviteeUser: any;
  let inviteeToken: string;
  let otherUser: any;
  let otherToken: string;

  beforeAll(async () => {
    ownerUser = await createTestUser('owner');
    ownerToken = await issueTestAccessToken(prisma, ownerUser.id, 'web');

    project = await createTestProject(ownerUser.id);

    inviteeUser = await createTestUser('invitee');
    inviteeToken = await issueTestAccessToken(prisma, inviteeUser.id, 'web');

    otherUser = await createTestUser('other');
    otherToken = await issueTestAccessToken(prisma, otherUser.id, 'web');
  });

  test('1. Owner can create invite, token is returned and stored as SHA-256 hash', async () => {
    const res = await request(app)
      .post(`/api/projects/${project.id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: inviteeUser.email,
        role: 'DEVELOPER',
      });

    expect(res.status).toBe(201);
    expect(res.body.invite).toBeDefined();
    expect(res.body.token).toBeDefined();
    expect(res.body.invite.email).toBe(inviteeUser.email.toLowerCase());

    // Check DB stores only hash, never raw token
    const rawToken = res.body.token;
    const dbInvite = await prisma.invite.findUnique({
      where: { id: res.body.invite.id },
    });
    expect(dbInvite).toBeDefined();
    expect(dbInvite?.tokenHash).toBe(hashInviteToken(rawToken));
    expect(dbInvite?.tokenHash).not.toBe(rawToken);
  });

  test('2. Re-inviting the same email updates existing invite instead of duplicating', async () => {
    const res = await request(app)
      .post(`/api/projects/${project.id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: inviteeUser.email,
        role: 'ADMIN',
      });

    expect(res.status).toBe(201);
    expect(res.body.isResend).toBe(true);
    expect(res.body.invite.role).toBe('ADMIN');

    // Confirm only one pending invite exists for this email
    const pendingInvites = await prisma.invite.findMany({
      where: { projectId: project.id, email: inviteeUser.email.toLowerCase(), status: 'PENDING' },
    });
    expect(pendingInvites.length).toBe(1);
  });

  test('3. Safe invite preview endpoint returns masked email and project info without leaking credentials', async () => {
    // Create fresh invite
    const createRes = await request(app)
      .post(`/api/projects/${project.id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: inviteeUser.email,
        role: 'DEVELOPER',
      });

    const token = createRes.body.token;

    const previewRes = await request(app).get(`/api/invites/${token}`);
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.invite.projectName).toBe(project.name);
    expect(previewRes.body.invite.role).toBe('DEVELOPER');
    expect(previewRes.body.invite.status).toBe('PENDING');
    expect(previewRes.body.invite.maskedEmail).toContain('***');
    expect(previewRes.body.invite.maskedEmail).not.toBe(inviteeUser.email);
  });

  test('4. Logged in user with mismatched email gets 403 on accept', async () => {
    const createRes = await request(app)
      .post(`/api/projects/${project.id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: inviteeUser.email,
        role: 'DEVELOPER',
      });

    const token = createRes.body.token;

    // otherUser tries to accept inviteeUser's invite
    const acceptRes = await request(app)
      .post(`/api/invites/${token}/accept`)
      .set('Authorization', `Bearer ${otherToken}`);

    expect(acceptRes.status).toBe(403);
    expect(acceptRes.body.error).toContain('This invite was sent to');
  });

  test('5. Valid invitee accepts invite -> creates Membership row and marks invite ACCEPTED', async () => {
    const createRes = await request(app)
      .post(`/api/projects/${project.id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: inviteeUser.email,
        role: 'DEVELOPER',
      });

    const token = createRes.body.token;

    const acceptRes = await request(app)
      .post(`/api/invites/${token}/accept`)
      .set('Authorization', `Bearer ${inviteeToken}`);

    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.message).toBe('Invitation accepted successfully');

    // Verify ProjectMember created
    const member = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: inviteeUser.id } },
    });
    expect(member).toBeDefined();
    expect(member?.role).toBe('DEVELOPER');

    // Verify invite marked accepted
    const invite = await prisma.invite.findFirst({
      where: { projectId: project.id, email: inviteeUser.email.toLowerCase() },
    });
    expect(invite?.status).toBe('ACCEPTED');
    expect(invite?.acceptedById).toBe(inviteeUser.id);
  });

  test('6. Attempting to accept already accepted invite returns 400', async () => {
    const invite = await prisma.invite.findFirst({
      where: { projectId: project.id, email: inviteeUser.email.toLowerCase(), status: 'ACCEPTED' },
    });
    expect(invite).toBeDefined();

    // Generate a fresh invite to test double accept
    const testUser = await createTestUser('double');
    const testToken = await issueTestAccessToken(prisma, testUser.id, 'web');

    const createRes = await request(app)
      .post(`/api/projects/${project.id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: testUser.email,
        role: 'VIEWER',
      });

    const rawToken = createRes.body.token;

    // Accept once
    const firstAccept = await request(app)
      .post(`/api/invites/${rawToken}/accept`)
      .set('Authorization', `Bearer ${testToken}`);
    expect(firstAccept.status).toBe(200);

    // Accept second time
    const secondAccept = await request(app)
      .post(`/api/invites/${rawToken}/accept`)
      .set('Authorization', `Bearer ${testToken}`);
    expect(secondAccept.status).toBe(400);
    expect(secondAccept.body.error).toContain('already been accepted');
  });

  test('7. Revoking an invite prevents acceptance', async () => {
    const testUser = await createTestUser('revokable');
    const testToken = await issueTestAccessToken(prisma, testUser.id, 'web');

    const createRes = await request(app)
      .post(`/api/projects/${project.id}/invites`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: testUser.email,
        role: 'DEVELOPER',
      });

    const inviteId = createRes.body.invite.id;
    const rawToken = createRes.body.token;

    // Revoke
    const revokeRes = await request(app)
      .delete(`/api/projects/${project.id}/invites/${inviteId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(revokeRes.status).toBe(200);

    // Try accept
    const acceptRes = await request(app)
      .post(`/api/invites/${rawToken}/accept`)
      .set('Authorization', `Bearer ${testToken}`);
    expect(acceptRes.status).toBe(400);
    expect(acceptRes.body.error).toContain('revoked');
  });

  test('8. Role hierarchy and last OWNER protection', async () => {
    // Owner cannot demote themselves if they are the only owner
    const demoteRes = await request(app)
      .patch(`/api/projects/${project.id}/members/${ownerUser.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ role: 'DEVELOPER' });

    expect(demoteRes.status).toBe(400);
    expect(demoteRes.body.error).toContain('cannot be demoted');

    // Owner cannot remove themselves if they are the only owner
    const removeRes = await request(app)
      .delete(`/api/projects/${project.id}/members/${ownerUser.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(removeRes.status).toBe(400);
    expect(removeRes.body.error).toContain('cannot be removed');
  });
});
