import { expect, test, vi } from 'vitest';
import { createHash } from 'node:crypto';

test('redactLogger recursively scrubs objects, Errors, and database/redis URLs', async () => {
  const { redact } = await import('../middleware/redactLogger.js');
  const scrubbed = redact({
    password: 'super-secret-password',
    nested: {
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiIxIn0.signature1234567890',
      dbUrl: 'postgresql://user:secretpass@db.example.com:5432/app',
      redisUrl: 'rediss://default:secretredis@redis.example.com:6379',
    },
    err: new Error('Failed connecting to postgresql://admin:topsecret@host:5432/db'),
  }) as any;

  expect(scrubbed.password).toBe('[REDACTED]');
  expect(scrubbed.nested.authorization).toBe('[REDACTED]');
  expect(scrubbed.nested.dbUrl).not.toContain('secretpass');
  expect(scrubbed.nested.redisUrl).not.toContain('secretredis');
  expect(scrubbed.err.message).not.toContain('topsecret');
});

test('writeAuditEventForUser emits hashVersion 2 chained rows verifiable by computeAuditRowHash', async () => {
  const oldKey = process.env.AUDIT_HMAC_KEY;
  process.env.AUDIT_HMAC_KEY = 'synthetic-audit-hmac-key-32-characters-minimum';

  const createdRows: any[] = [];
  const mockTx = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    user: { findUnique: vi.fn().mockResolvedValue({ actorRef: 'actor-ref-1' }) },
    auditLog: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(async ({ data }: any) => {
        createdRows.push(data);
        return data;
      }),
    },
  };

  try {
    const { writeAuditEventForUser, computeAuditRowHash, GENESIS_HASH } = await import('../middleware/audit.js');
    const fakeReq: any = {
      headers: { 'user-agent': 'vitest-agent' },
      socket: { remoteAddress: '127.0.0.1' },
    };

    await writeAuditEventForUser(
      'user-1',
      fakeReq,
      { action: 'USER_LOGIN', metadata: { method: 'password' } },
      mockTx
    );

    expect(createdRows).toHaveLength(1);
    const row = createdRows[0];
    expect(row.hashVersion).toBe(2);
    expect(row.prevHash).toBe(GENESIS_HASH);
    expect(row.actorRef).toBe('actor-ref-1');

    const metadataHash = createHash('sha256').update(row.metadata).digest('hex');
    const expectedHash = computeAuditRowHash(
      row.prevHash,
      row.chainScope,
      row.actorRef,
      row.createdAt.toISOString(),
      row.action,
      row.resourceType,
      row.resourceId,
      row.resourceKey,
      row.ipAddress,
      row.userAgent,
      metadataHash,
      process.env.AUDIT_HMAC_KEY!
    );
    expect(row.rowHash).toBe(expectedHash);
  } finally {
    if (oldKey === undefined) delete process.env.AUDIT_HMAC_KEY;
    else process.env.AUDIT_HMAC_KEY = oldKey;
  }
});
