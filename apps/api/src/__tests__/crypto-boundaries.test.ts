import { beforeAll, describe, expect, test, vi } from 'vitest';
import crypto from 'node:crypto';

const projectRows = new Map<string, { id: string; wrappedDek: string | null; kekVersion: string }>();
vi.mock('../db/prisma', () => ({
  default: {
    project: {
      findUnique: vi.fn(async ({ where }: any) => {
        const row = projectRows.get(where.id);
        return row ? { ...row } : null;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const row = projectRows.get(where.id);
        if (!row || row.wrappedDek !== where.wrappedDek) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
    },
  },
}));

let envelope: typeof import('../crypto/envelope.js');
let kek: typeof import('../crypto/kek.js');
let getOrCreateProjectDek: typeof import('../crypto/project-dek.js').getOrCreateProjectDek;

beforeAll(async () => {
  process.env.MASTER_KEK = 'a'.repeat(64); // synthetic test key
  delete process.env.MASTER_KEKS;
  delete process.env.ACTIVE_KEK_VERSION;
  envelope = await import('../crypto/envelope.js');
  kek = await import('../crypto/kek.js');
  ({ getOrCreateProjectDek } = await import('../crypto/project-dek.js'));
});

describe('GCM and envelope boundaries', () => {
  const ctx = { projectId: 'project-a', environmentId: 'env-a', secretId: 'secret-a', key: 'TOKEN', version: 1 };

  test('fresh nonces and full tags, including across repeated encryption', () => {
    const dek = envelope.generateDek();
    const nonces = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const blob = envelope.encryptValue(dek, 'synthetic-value', ctx);
      expect(Buffer.from(blob.nonce, 'base64')).toHaveLength(12);
      expect(Buffer.from(blob.authTag, 'base64')).toHaveLength(16);
      nonces.add(blob.nonce);
    }
    expect(nonces.size).toBe(1000);
    dek.fill(0);
  });

  test('rejects tamper, wrong tag/key/AAD and stored-AAD substitution', () => {
    const dek = envelope.generateDek();
    const blob = envelope.encryptValue(dek, 'synthetic-value', ctx);
    const flip = (value: string) => {
      const bytes = Buffer.from(value, 'base64');
      bytes[0] ^= 1;
      return bytes.toString('base64');
    };
    expect(() => envelope.decryptValue(dek, { ...blob, ciphertext: flip(blob.ciphertext) }, ctx)).toThrow();
    expect(() => envelope.decryptValue(dek, { ...blob, authTag: flip(blob.authTag) }, ctx)).toThrow();
    expect(() => envelope.decryptValue(dek, { ...blob, authTag: 'AA==' }, ctx)).toThrow();
    expect(() => envelope.decryptValue(envelope.generateDek(), blob, ctx)).toThrow();
    expect(() => envelope.decryptValue(dek, blob, { ...ctx, projectId: 'project-b' })).toThrow();
    expect(() => envelope.decryptValue(dek, { ...blob, aad: blob.aad }, { ...ctx, environmentId: 'env-b' })).toThrow();
    dek.fill(0);
  });

  test('wrapped DEK is bound to project and KEK version', () => {
    const dek = envelope.generateDek();
    const wrapped = kek.wrapDek(dek, 'project-a');
    expect(kek.unwrapDek(wrapped, 'project-a', 'v1')).toEqual(dek);
    expect(() => kek.unwrapDek(wrapped, 'project-b', 'v1')).toThrow();
    expect(() => kek.unwrapDek(wrapped, 'project-a', 'missing')).toThrow();
    expect(() => kek.unwrapDek(kek.wrapDek(dek, 'project-a').slice(2), 'project-a')).toThrow();
    expect(() => kek.wrapDek(Buffer.alloc(16), 'project-a')).toThrow();
    dek.fill(0);
  });

  test('concurrent first writers converge on the stored project DEK', async () => {
    const id = crypto.randomUUID();
    projectRows.set(id, { id, wrappedDek: null, kekVersion: 'v1' });
    const keys = await Promise.all(Array.from({ length: 20 }, () => getOrCreateProjectDek(id)));
    expect(keys.every((key) => key.equals(keys[0]))).toBe(true);
    expect(kek.unwrapDek(projectRows.get(id)!.wrappedDek!, id, 'v1')).toEqual(keys[0]);
    keys.forEach((key) => key.fill(0));
  });
});
