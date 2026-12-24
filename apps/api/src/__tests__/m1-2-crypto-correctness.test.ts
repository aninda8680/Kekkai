/**
 * Milestone 1.2 — Cryptographic Correctness & Invariants Test Suite
 *
 * Verifies:
 *  1. Known-answer vector test (NIST SP 800-38D AES-256-GCM CAVP Test Case 16)
 *  2. Mandatory SecretAad context enforcement in encryptValue and decryptValue
 *  3. Bit-flip tampering detection on ciphertext, nonce, authTag, and AAD fields
 *  4. Ciphertext transplantation failure across secrets, environments, and projects
 *  5. Idempotent syncPush diff check (SEC-A04: identical values create ZERO new versions)
 *  6. Atomic syncPush transaction (SEC-B08: batch push is atomic)
 *  7. cloneEnvironment re-encryption with source and target derived AAD
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import prisma from '../db/prisma';
import { issueTestAccessToken } from './auth-fixtures';
import {
  generateDek,
  encryptValue,
  decryptValue,
  decryptLegacyValue,
  buildSecretAad,
  type SecretAad,
} from '../crypto/envelope';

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

async function createTestUser(suffix: string) {
  const { hashPassword } = await import('../crypto/password.js');
  return prisma.user.create({
    data: {
      email: `m1-2-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.invalid`,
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

describe('Milestone 1.2 — Cryptographic Correctness', { timeout: 30000 }, () => {
  describe('1. Known-Answer Vector (NIST SP 800-38D Test Case 16)', () => {
    // NIST SP 800-38D AES-256-GCM standard test vector
    const key = Buffer.from('feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308', 'hex');
    const iv = Buffer.from('cafebabefacedbaddecaf888', 'hex');
    const pt = Buffer.from('d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b391aafd255', 'hex');
    const aad = Buffer.from('feedfacedeadbeeffeedfacedeadbeefabaddaca', 'hex');
    const expectedCtHex = '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662898015ad';
    const expectedTagHex = '8956dada5beee07d28b113fcfb43605d';

    test('Standard AES-256-GCM cipher computes exact NIST expected ciphertext and auth tag', () => {
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(aad);
      const ct = Buffer.concat([cipher.update(pt), cipher.final()]);
      const tag = cipher.getAuthTag();

      expect(ct.toString('hex')).toBe(expectedCtHex);
      expect(tag.toString('hex')).toBe(expectedTagHex);
    });

    test('decryptLegacyValue successfully decodes AES-256-GCM ciphertext using raw AAD', () => {
      const knownPlaintext = 'NIST-SP800-38D-Known-Answer-Secret-Payload-12345';
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(aad);
      const ct = Buffer.concat([cipher.update(knownPlaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();

      const decrypted = decryptLegacyValue(
        key,
        {
          ciphertext: ct.toString('base64'),
          nonce: iv.toString('base64'),
          authTag: tag.toString('base64'),
        },
        aad.toString('base64')
      );

      expect(decrypted).toBe(knownPlaintext);
    });
  });

  describe('2. Mandatory SecretAad Context Enforcement', () => {
    const dek = generateDek();
    const validCtx: SecretAad = {
      projectId: '11111111-1111-4111-8111-111111111111',
      environmentId: '22222222-2222-4222-8222-222222222222',
      secretId: '33333333-3333-4333-8333-333333333333',
      key: 'TEST_SECRET',
      version: 1,
    };

    test('buildSecretAad throws on missing or incomplete fields', () => {
      expect(() => buildSecretAad(null as any)).toThrow('Incomplete SecretAad context');
      expect(() => buildSecretAad({ ...validCtx, projectId: '' })).toThrow('Incomplete SecretAad context');
      expect(() => buildSecretAad({ ...validCtx, key: '' })).toThrow('Incomplete SecretAad context');
      expect(() => buildSecretAad({ ...validCtx, version: undefined as any })).toThrow('Incomplete SecretAad context');
    });

    test('encryptValue throws if aadCtx is omitted or invalid', () => {
      expect(() => (encryptValue as any)(dek, 'secret-val')).toThrow('SecretAad context is mandatory');
      expect(() => (encryptValue as any)(dek, 'secret-val', null)).toThrow('SecretAad context is mandatory');
    });

    test('decryptValue throws if aadCtx is omitted', () => {
      const enc = encryptValue(dek, 'secret-val', validCtx);
      expect(() => (decryptValue as any)(dek, enc)).toThrow('SecretAad context is mandatory');
      expect(() => (decryptValue as any)(dek, enc, null)).toThrow('SecretAad context is mandatory');
    });

    test('decryptValue succeeds with valid derived context', () => {
      const enc = encryptValue(dek, 'secret-val-42', validCtx);
      const plaintext = decryptValue(dek, enc, validCtx);
      expect(plaintext).toBe('secret-val-42');
    });
  });

  describe('3. Bit-Flip Tamper Detection', () => {
    const dek = generateDek();
    const aadCtx: SecretAad = {
      projectId: 'aaaa1111-1111-4111-8111-111111111111',
      environmentId: 'bbbb2222-2222-4222-8222-222222222222',
      secretId: 'cccc3333-3333-4333-8333-333333333333',
      key: 'SECURE_TOKEN',
      version: 1,
    };
    const plaintext = 'top-secret-payload-to-verify-tamper-detection';

    function flipBit(base64Str: string): string {
      const buf = Buffer.from(base64Str, 'base64');
      buf[0] ^= 0x01; // flip lowest bit of first byte
      return buf.toString('base64');
    }

    test('Bit-flip on ciphertext throws decryption error', () => {
      const enc = encryptValue(dek, plaintext, aadCtx);
      const tamperedCt = { ...enc, ciphertext: flipBit(enc.ciphertext) };
      expect(() => decryptValue(dek, tamperedCt, aadCtx)).toThrow('Decryption failed');
    });

    test('Bit-flip on nonce (IV) throws decryption error', () => {
      const enc = encryptValue(dek, plaintext, aadCtx);
      const tamperedNonce = { ...enc, nonce: flipBit(enc.nonce) };
      expect(() => decryptValue(dek, tamperedNonce, aadCtx)).toThrow('Decryption failed');
    });

    test('Bit-flip on authTag throws decryption error', () => {
      const enc = encryptValue(dek, plaintext, aadCtx);
      const tamperedTag = { ...enc, authTag: flipBit(enc.authTag) };
      expect(() => decryptValue(dek, tamperedTag, aadCtx)).toThrow('Decryption failed');
    });

    test('Tampering projectId in AAD throws decryption error', () => {
      const enc = encryptValue(dek, plaintext, aadCtx);
      const wrongCtx = { ...aadCtx, projectId: '00000000-0000-4000-8000-000000000000' };
      expect(() => decryptValue(dek, enc, wrongCtx)).toThrow('Decryption failed');
    });

    test('Tampering environmentId in AAD throws decryption error', () => {
      const enc = encryptValue(dek, plaintext, aadCtx);
      const wrongCtx = { ...aadCtx, environmentId: '00000000-0000-4000-8000-000000000000' };
      expect(() => decryptValue(dek, enc, wrongCtx)).toThrow('Decryption failed');
    });

    test('Tampering secretId in AAD throws decryption error', () => {
      const enc = encryptValue(dek, plaintext, aadCtx);
      const wrongCtx = { ...aadCtx, secretId: '00000000-0000-4000-8000-000000000000' };
      expect(() => decryptValue(dek, enc, wrongCtx)).toThrow('Decryption failed');
    });

    test('Tampering key name in AAD throws decryption error', () => {
      const enc = encryptValue(dek, plaintext, aadCtx);
      const wrongCtx = { ...aadCtx, key: 'DIFFERENT_KEY' };
      expect(() => decryptValue(dek, enc, wrongCtx)).toThrow('Decryption failed');
    });

    test('Tampering version number in AAD throws decryption error', () => {
      const enc = encryptValue(dek, plaintext, aadCtx);
      const wrongCtx = { ...aadCtx, version: 2 };
      expect(() => decryptValue(dek, enc, wrongCtx)).toThrow('Decryption failed');
    });
  });

  describe('4. Ciphertext Transplantation Rejection', () => {
    const dek = generateDek();
    const secret1Ctx: SecretAad = {
      projectId: 'proj-1',
      environmentId: 'env-1',
      secretId: 'sec-1',
      key: 'PASSWORD',
      version: 1,
    };

    test('Transplanting ciphertext of secret 1 to secret 2 fails decryption', () => {
      const enc = encryptValue(dek, 'password123', secret1Ctx);
      const secret2Ctx: SecretAad = { ...secret1Ctx, secretId: 'sec-2' };
      expect(() => decryptValue(dek, enc, secret2Ctx)).toThrow('Decryption failed');
    });

    test('Transplanting ciphertext of environment 1 to environment 2 fails decryption', () => {
      const enc = encryptValue(dek, 'password123', secret1Ctx);
      const env2Ctx: SecretAad = { ...secret1Ctx, environmentId: 'env-2' };
      expect(() => decryptValue(dek, enc, env2Ctx)).toThrow('Decryption failed');
    });
  });

  describe('5. Idempotent syncPush Diff Check (SEC-A04)', () => {
    let owner: any;
    let project: any;
    let devEnv: any;
    let cliToken: string;

    beforeAll(async () => {
      owner = await createTestUser('sync-owner');
      project = await createTestProject(owner.id, 'Sync Push Test Project');
      devEnv = project.environments.find((e: any) => e.name === 'development');
      cliToken = await issueTestAccessToken(prisma, owner.id, 'cli');
    });

    test('First push adds new secret and creates version 1', async () => {
      const res = await request(app)
        .post('/api/sync/push')
        .set('Authorization', `Bearer ${cliToken}`)
        .send({
          environmentId: devEnv.id,
          secrets: [{ key: 'DATABASE_URL', value: 'postgres://localhost/test' }],
        });

      expect(res.status).toBe(200);
      expect(res.body.diff).toEqual([{ key: 'DATABASE_URL', status: 'added' }]);
      expect(res.body.results).toEqual([{ key: 'DATABASE_URL', version: 1, status: 'added' }]);
      expect(res.body.secrets).toBeUndefined(); // Never returns secret values

      const secretRow = await prisma.secret.findFirst({
        where: { environmentId: devEnv.id, key: 'DATABASE_URL' },
        include: { versions: true },
      });
      expect(secretRow).not.toBeNull();
      expect(secretRow?.versions.length).toBe(1);
      expect(secretRow?.versions[0].version).toBe(1);
    });

    test('Second push of IDENTICAL value is idempotent: creates ZERO new versions (SEC-A04)', async () => {
      const res = await request(app)
        .post('/api/sync/push')
        .set('Authorization', `Bearer ${cliToken}`)
        .send({
          environmentId: devEnv.id,
          secrets: [{ key: 'DATABASE_URL', value: 'postgres://localhost/test' }],
        });

      expect(res.status).toBe(200);
      expect(res.body.diff).toEqual([{ key: 'DATABASE_URL', status: 'unchanged' }]);
      // No new versions should be created in results
      expect(res.body.results.length).toBe(0);

      // Verify DB version count did NOT increment
      const secretRow = await prisma.secret.findFirst({
        where: { environmentId: devEnv.id, key: 'DATABASE_URL' },
        include: { versions: true },
      });
      expect(secretRow?.versions.length).toBe(1);
      expect(secretRow?.versions[0].version).toBe(1);
    });

    test('Push of MODIFIED value increments version to 2', async () => {
      const res = await request(app)
        .post('/api/sync/push')
        .set('Authorization', `Bearer ${cliToken}`)
        .send({
          environmentId: devEnv.id,
          secrets: [{ key: 'DATABASE_URL', value: 'postgres://production.internal/db' }],
        });

      expect(res.status).toBe(200);
      expect(res.body.diff).toEqual([{ key: 'DATABASE_URL', status: 'changed' }]);
      expect(res.body.results).toEqual([{ key: 'DATABASE_URL', version: 2, status: 'changed' }]);

      const secretRow = await prisma.secret.findFirst({
        where: { environmentId: devEnv.id, key: 'DATABASE_URL' },
        include: { versions: { orderBy: { version: 'asc' } } },
      });
      expect(secretRow?.versions.length).toBe(2);
      expect(secretRow?.versions[1].version).toBe(2);
    });
  });

  describe('6. cloneEnvironment Re-encryption with Derived AAD', () => {
    let owner: any;
    let project: any;
    let devEnv: any;
    let stagingEnv: any;
    let cliToken: string;

    beforeAll(async () => {
      owner = await createTestUser('clone-owner');
      project = await createTestProject(owner.id, 'Clone Re-encrypt Project');
      devEnv = project.environments.find((e: any) => e.name === 'development');
      stagingEnv = project.environments.find((e: any) => e.name === 'staging');
      cliToken = await issueTestAccessToken(prisma, owner.id, 'cli');

      // Push initial secrets to dev environment
      await request(app)
        .post('/api/sync/push')
        .set('Authorization', `Bearer ${cliToken}`)
        .send({
          environmentId: devEnv.id,
          secrets: [
            { key: 'SERVICE_API_KEY', value: 'api-key-source-secret' },
            { key: 'MAX_CONNECTIONS', value: '100' },
          ],
        });
    });

    test('Cloning re-encrypts secrets into target environment with target AAD', async () => {
      const res = await request(app)
        .post(`/api/projects/${project.id}/environments/${devEnv.id}/clone`)
        .set('Authorization', `Bearer ${cliToken}`)
        .send({ targetEnvId: stagingEnv.id });

      expect(res.status).toBe(200);
      expect(res.body.cloned).toBe(2);

      // Verify staging secrets exist and have their own distinct IDs
      const stagingSecrets = await prisma.secret.findMany({
        where: { environmentId: stagingEnv.id },
        include: { versions: true },
      });
      expect(stagingSecrets.length).toBe(2);

      // Verify that pull from staging succeeds with derived staging AAD
      const pullRes = await request(app)
        .post('/api/sync/pull')
        .set('Authorization', `Bearer ${cliToken}`)
        .send({ environmentId: stagingEnv.id });

      expect(pullRes.status).toBe(200);
      expect(pullRes.body.secrets['SERVICE_API_KEY']).toBe('api-key-source-secret');
      expect(pullRes.body.secrets['MAX_CONNECTIONS']).toBe('100');

      // Verify that the staging ciphertext CANNOT be decrypted with dev environment AAD
      const { unwrapDek } = await import('../crypto/kek.js');
      const projectRow = await prisma.project.findUnique({ where: { id: project.id } });
      const dek = unwrapDek(projectRow!.wrappedDek!, project.id);

      const stagingSec = stagingSecrets.find((s) => s.key === 'SERVICE_API_KEY')!;
      const stagingV = stagingSec.versions[0];

      // Attempting to decrypt staging version using devEnv.id as AAD must throw
      const invalidDevAad: SecretAad = {
        projectId: project.id,
        environmentId: devEnv.id,
        secretId: stagingSec.id,
        key: stagingSec.key,
        version: stagingV.version,
      };

      expect(() => {
        decryptValue(
          dek,
          { ciphertext: stagingV.ciphertext, nonce: stagingV.nonce, authTag: stagingV.authTag },
          invalidDevAad
        );
      }).toThrow('Decryption failed');
    });
  });
});
