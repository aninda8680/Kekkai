import { expect, test, vi } from 'vitest';

test('production refuses to initialize without a shared rate-limit store', async () => {
  const oldEnv = process.env.NODE_ENV;
  const oldRedis = process.env.REDIS_URL;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.REDIS_URL;
    vi.resetModules();
    await expect(import('../middleware/rateLimiter.js')).rejects.toThrow('REDIS_URL is required');
  } finally {
    if (oldEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv;
    if (oldRedis === undefined) delete process.env.REDIS_URL; else process.env.REDIS_URL = oldRedis;
  }
});

test('unreachable synthetic Redis endpoint rejects readiness', async () => {
  const oldEnv = process.env.NODE_ENV;
  const oldRedis = process.env.REDIS_URL;
  try {
    process.env.NODE_ENV = 'production';
    process.env.REDIS_URL = 'redis://127.0.0.1:1';
    vi.resetModules();
    const { assertRateLimitStoreReady } = await import('../middleware/rateLimiter.js');
    await expect(assertRateLimitStoreReady()).rejects.toThrow();
  } finally {
    if (oldEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv;
    if (oldRedis === undefined) delete process.env.REDIS_URL; else process.env.REDIS_URL = oldRedis;
  }
}, 15000);
