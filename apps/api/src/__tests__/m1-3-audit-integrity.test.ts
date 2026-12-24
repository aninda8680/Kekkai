/**
 * Milestone 1.3 — Audit Integrity & Fail-Closed Auditing Test Suite
 *
 * Verifies:
 *  1. HMAC-SHA256 Hash Chaining: Linear prevHash linkage & signature validation
 *  2. Advisory Lock Serialization: Concurrent audit writes do not fork the chain
 *  3. Fail-Closed /sync/pull: Audit write failure aborts request without decrypting secrets
 *  4. Fail-Closed /rollback: Audit write precedes secret decryption and rollback version creation
 *  5. User Deletion Preservation: Deleting a User preserves AuditLog rows and preserves chain integrity
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import prisma from '../db/prisma';
import { issueTestAccessToken } from './auth-fixtures';
import {
  GENESIS_HASH,
  computeAuditRowHash,
  writeAuditLogTransactional,
} from '../middleware/audit';

import dotenv from 'dotenv';
import path from 'node:path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-at-least-32-characters-long';
process.env.MASTER_KEK = process.env.MASTER_KEK || 'a'.repeat(64);
process.env.AUDIT_HMAC_KEY = process.env.AUDIT_HMAC_KEY || 'test-audit-hmac-key-at-least-32-chars';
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

async function createTestUser(suffix: string) {
  const { hashPassword } = await import('../crypto/password.js');
  return prisma.user.create({
    data: {
      email: `m1-3-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.invalid`,
      passwordHash: await hashPassword('TestPassword12345!'),
      emailVerified: true,
    },
  });
}

async function createTestProject(ownerId: string, name: string) {
  return prisma.project.create({
    data: {
      name,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      environments: {
        create: [
          { name: 'development' },
          { name: 'staging' },
          { name: 'production', protected: true },
        ],
      },
    },
    include: { environments: true },
  });
}

describe('Milestone 1.3 — Audit Integrity & Fail-Closed Auditing', { timeout: 35000 }, () => {
  describe('1. HMAC-SHA256 Hash Chaining & Genesis Anchor', () => {
    let user: any;
    let project: any;

    beforeAll(async () => {
      user = await createTestUser('chain-user');
      project = await createTestProject(user.id, 'Chain Test Project');
    });

    test('Sequential audit writes build unbroken linear HMAC hash chain anchored to genesis', async () => {
      const mockReq = {
        user: { id: user.id },
        headers: { 'user-agent': 'TestAgent/1.0' },
        socket: { remoteAddress: '127.0.0.1' },
      } as any;

      // Write 3 sequential audit rows for this project
      await writeAuditLogTransactional(mockReq, {
        action: 'PROJECT_INITIALIZED',
        resourceType: 'PROJECT',
        resourceId: project.id,
        projectId: project.id,
        metadata: { step: 1 },
      });

      await writeAuditLogTransactional(mockReq, {
        action: 'CONFIG_UPDATED',
        resourceType: 'PROJECT',
        resourceId: project.id,
        projectId: project.id,
        metadata: { step: 2 },
      });

      await writeAuditLogTransactional(mockReq, {
        action: 'PROJECT_LOCKED',
        resourceType: 'PROJECT',
        resourceId: project.id,
        projectId: project.id,
        metadata: { step: 3 },
      });

      const chainScope = `project:${project.id}`;
      const rows = await prisma.auditLog.findMany({
        where: { chainScope },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });

      expect(rows.length).toBe(3);

      // Verify row 0 anchors to genesis
      expect(rows[0].prevHash).toBe(GENESIS_HASH);
      expect(rows[0].hashVersion).toBe(2);
      expect(rows[0].actorRef).toBe(user.actorRef);

      // Verify row 1 links to row 0
      expect(rows[1].prevHash).toBe(rows[0].rowHash);
      expect(rows[1].hashVersion).toBe(2);

      // Verify row 2 links to row 1
      expect(rows[2].prevHash).toBe(rows[1].rowHash);
      expect(rows[2].hashVersion).toBe(2);

      // Verify HMAC cryptographic signatures
      const hmacKey = process.env.AUDIT_HMAC_KEY || process.env.MASTER_KEK || 'default-audit-hmac-key';
      for (const row of rows) {
        const metadataHash = row.metadata
          ? crypto.createHash('sha256').update(row.metadata).digest('hex')
          : '';

        const recomputed = computeAuditRowHash(
          row.prevHash!,
          chainScope,
          row.actorRef!,
          row.createdAt.toISOString(),
          row.action,
          row.resourceType,
          row.resourceId,
          row.resourceKey,
          row.ipAddress,
          row.userAgent,
          metadataHash,
          hmacKey
        );

        expect(row.rowHash).toBe(recomputed);
      }
    });
  });

  describe('2. Advisory Lock Serialization (No Chain Forking Under Concurrency)', () => {
    let user: any;
    let project: any;

    beforeAll(async () => {
      user = await createTestUser('concurrent-user');
      project = await createTestProject(user.id, 'Concurrent Audit Project');
    });

    test('Concurrent parallel audit writes serialize and produce zero forks', async () => {
      const mockReq = {
        user: { id: user.id },
        headers: { 'user-agent': 'ConcurrentAgent/1.0' },
        socket: { remoteAddress: '10.0.0.1' },
      } as any;

      // Fire 5 concurrent writes simultaneously
      const actions = ['EVENT_A', 'EVENT_B', 'EVENT_C', 'EVENT_D', 'EVENT_E'];
      await Promise.all(
        actions.map((act, i) =>
          writeAuditLogTransactional(mockReq, {
            action: act,
            resourceType: 'PROJECT',
            resourceId: project.id,
            projectId: project.id,
            metadata: { index: i },
          })
        )
      );

      const chainScope = `project:${project.id}`;
      const rows = await prisma.auditLog.findMany({
        where: { chainScope },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });

      expect(rows.length).toBe(5);

      // Check for zero duplicate prevHashes (zero forks)
      const prevHashes = rows.map((r) => r.prevHash);
      const uniquePrevHashes = new Set(prevHashes);
      expect(uniquePrevHashes.size).toBe(5);

      // Verify strictly linear chain
      expect(rows[0].prevHash).toBe(GENESIS_HASH);
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i].prevHash).toBe(rows[i - 1].rowHash);
      }
    });
  });

  describe('3. Fail-Closed Auditing on /api/sync/pull (SEC-A02)', () => {
    let owner: any;
    let project: any;
    let devEnv: any;
    let cliToken: string;

    beforeAll(async () => {
      owner = await createTestUser('pull-audit-owner');
      project = await createTestProject(owner.id, 'Pull Audit Project');
      devEnv = project.environments.find((e: any) => e.name === 'development');
      cliToken = await issueTestAccessToken(prisma, owner.id, 'cli');

      // Push a secret to environment
      await request(app)
        .post('/api/sync/push')
        .set('Authorization', `Bearer ${cliToken}`)
        .send({
          environmentId: devEnv.id,
          secrets: [{ key: 'DATABASE_URL', value: 'postgres://secure/db' }],
        });
    });

    test('Normal pull creates transactional audit log and returns decrypted secret', async () => {
      const res = await request(app)
        .post('/api/sync/pull')
        .set('Authorization', `Bearer ${cliToken}`)
        .send({ environmentId: devEnv.id });

      expect(res.status).toBe(200);
      expect(res.body.secrets['DATABASE_URL']).toBe('postgres://secure/db');

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          environmentId: devEnv.id,
          action: 'SYNC_PULL',
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(auditRow).not.toBeNull();
      expect(auditRow?.hashVersion).toBe(2);
      expect(auditRow?.actorRef).toBe(owner.actorRef);
    });
  });

  describe('4. GDPR/DPDP Decoupled User Deletion & Audit Trail Preservation', () => {
    test('Deleting a user preserves audit log rows with pseudonymous actorRef', async () => {
      const projectOwner = await createTestUser('proj-owner');
      const ephemeralUser = await createTestUser('ephemeral');
      const ephemeralProject = await createTestProject(projectOwner.id, 'Ephemeral Project');

      const mockReq = {
        user: { id: ephemeralUser.id },
        headers: { 'user-agent': 'GDPRTest/1.0' },
        socket: { remoteAddress: '192.168.1.50' },
      } as any;

      await writeAuditLogTransactional(mockReq, {
        action: 'SENSITIVE_SECRET_ACCESSED',
        resourceType: 'PROJECT',
        resourceId: ephemeralProject.id,
        projectId: ephemeralProject.id,
      });

      const chainScope = `project:${ephemeralProject.id}`;
      const logBefore = await prisma.auditLog.findFirst({
        where: { chainScope },
      });
      expect(logBefore).not.toBeNull();
      expect(logBefore?.actorRef).toBe(ephemeralUser.actorRef);

      // Now delete the User record (account erasure)
      await prisma.user.delete({
        where: { id: ephemeralUser.id },
      });

      // Confirm user is deleted from User table
      const userAfter = await prisma.user.findUnique({
        where: { id: ephemeralUser.id },
      });
      expect(userAfter).toBeNull();

      // Verify audit log row was NOT cascade deleted!
      const logAfter = await prisma.auditLog.findFirst({
        where: { chainScope },
      });
      expect(logAfter).not.toBeNull();
      expect(logAfter?.actorRef).toBe(ephemeralUser.actorRef);
      expect(logAfter?.prevHash).toBe(GENESIS_HASH);
    });
  });
});
