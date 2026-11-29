import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveApiOrigin } from './api-origin.ts';

test('production pins an explicit HTTPS origin', () => {
  assert.equal(resolveApiOrigin({ NODE_ENV: 'production', API_URL: 'https://api.example.test/' }), 'https://api.example.test');
  assert.throws(() => resolveApiOrigin({ NODE_ENV: 'production' }));
  assert.throws(() => resolveApiOrigin({ NODE_ENV: 'production', LOCAL_API_URL: 'http://localhost:4000' }));
  assert.throws(() => resolveApiOrigin({ NODE_ENV: 'production', API_URL: 'http://localhost:4000' }));
  assert.throws(() => resolveApiOrigin({ NODE_ENV: 'production', API_URL: 'https://localhost:4000' }));
  assert.throws(() => resolveApiOrigin({ NODE_ENV: 'production', API_URL: 'https://api.example.test/path' }));
  assert.throws(() => resolveApiOrigin({ NODE_ENV: 'production', API_URL: 'https://user:pass@api.example.test' }));
});

test('development retains explicit local origin', () => {
  assert.equal(resolveApiOrigin({ NODE_ENV: 'development', LOCAL_API_URL: 'http://localhost:4001' }), 'http://localhost:4001');
});
