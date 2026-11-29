import { expect, test } from 'vitest';

test('transactional audit rejects missing actor before any database write', async () => {
  const { writeAuditLogTransactional } = await import('../middleware/audit.js');
  await expect(writeAuditLogTransactional({ user: undefined } as any, { action: 'SECRET_ACCESSED' }))
    .rejects.toThrow('Audit actor required');
});

test('transactional audit rejects missing HMAC key before any database write', async () => {
  const oldAudit = process.env.AUDIT_HMAC_KEY;
  const oldMaster = process.env.MASTER_KEK;
  const oldEnv = process.env.NODE_ENV;
  try {
    delete process.env.AUDIT_HMAC_KEY;
    delete process.env.MASTER_KEK;
    process.env.NODE_ENV = 'test';
    const { writeAuditLogTransactional } = await import('../middleware/audit.js');
    await expect(writeAuditLogTransactional({ user: { id: 'synthetic-user' } } as any, { action: 'SECRET_ACCESSED' }))
      .rejects.toThrow('Audit HMAC key is not configured');
  } finally {
    if (oldAudit === undefined) delete process.env.AUDIT_HMAC_KEY; else process.env.AUDIT_HMAC_KEY = oldAudit;
    if (oldMaster === undefined) delete process.env.MASTER_KEK; else process.env.MASTER_KEK = oldMaster;
    if (oldEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv;
  }
});
