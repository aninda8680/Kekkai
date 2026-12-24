import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./validate-deploy-config.mjs', import.meta.url));
const base = {
  DEPLOY_ENV: 'staging', DEPLOY_PROJECT: 'cloak-env-staging',
  API_IMAGE: `registry.invalid/api@sha256:${'a'.repeat(64)}`,
  WEB_IMAGE: `registry.invalid/web@sha256:${'b'.repeat(64)}`,
  API_LOOPBACK_PORT: '4400', WEB_LOOPBACK_PORT: '3300',
  DATABASE_URL: 'postgresql://synthetic:synthetic@db.staging.invalid:5432/synthetic?sslmode=verify-full',
  EXPECTED_DB_HOST: 'db.staging.invalid',
  REDIS_URL: 'rediss://synthetic:synthetic@redis.staging.invalid:6379',
  EXPECTED_REDIS_HOST: 'redis.staging.invalid',
  JWT_SECRET: 'synthetic-jwt-secret-at-least-32-characters',
  MASTER_KEK: 'a'.repeat(64), MASTER_KEKS: '',
  AUDIT_HMAC_KEY: 'synthetic-audit-key-at-least-32-characters',
  AUDIT_HMAC_KEY_VERSION: 'v1',
  ALLOWED_ORIGINS: 'https://app.staging.invalid',
  FRONTEND_URL: 'https://app.staging.invalid', API_URL: 'https://api.staging.invalid',
  SMTP_URL: 'smtps://synthetic-mail-user:synthetic-mail-password@smtp.staging.invalid:465',
  EMAIL_FROM: 'verify@staging.invalid',
};

function check(overrides = {}) {
  return spawnSync(process.execPath, [script], {
    env: { ...process.env, ...base, ...overrides }, encoding: 'utf8',
  });
}

test('accepts synthetic staging configuration without echoing secret values', () => {
  const result = check();
  assert.equal(result.status, 0);
  assert.doesNotMatch(result.stdout + result.stderr, /synthetic-jwt-secret|synthetic-audit-key|synthetic-mail-password/);
});

test('rejects unsafe database TLS and wrong expected host', () => {
  const result = check({ DATABASE_URL: 'postgresql://synthetic:synthetic@other.invalid/synthetic?sslmode=require' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DATABASE_URL/);
});

test('rejects plaintext Redis and mutable image tags', () => {
  const result = check({ REDIS_URL: 'redis://synthetic:synthetic@redis.staging.invalid:6379', API_IMAGE: 'registry.invalid/api:latest' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /REDIS_URL/);
  assert.match(result.stderr, /API_IMAGE/);
});

test('rejects missing or reused signing material', () => {
  const result = check({ MASTER_KEK: '', AUDIT_HMAC_KEY: 'synthetic-jwt-secret-at-least-32-characters' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /MASTER_KEK/);
});
