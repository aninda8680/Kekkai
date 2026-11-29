import { beforeAll, expect, test } from 'vitest';
import request from 'supertest';

let app: any;
beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.REDIS_URL = '';
  process.env.DATABASE_URL = 'postgresql://127.0.0.1:5432/test';
  process.env.JWT_SECRET = 'synthetic-jwt-secret-32-characters-minimum';
  process.env.MASTER_KEK = 'a'.repeat(64);
  ({ default: app } = await import('../server.js'));
});

test('CORS rejects unlisted origin with generic error and no reflected input', async () => {
  const response = await request(app).get('/health').set('Origin', 'https://untrusted.example.test');
  expect(response.status).toBe(500);
  expect(response.body).toEqual({ error: 'Internal server error' });
  expect(response.text).not.toContain('untrusted.example.test');
});

test('JSON body limit rejects oversized payload without echoing its value', async () => {
  const response = await request(app).post('/api/auth/login').send({ email: 'a'.repeat(270_000), password: 'synthetic' });
  expect(response.status).toBe(413);
  expect(response.body).toEqual({ error: 'Request body too large' });
});

test('security headers are set on healthy response', async () => {
  const response = await request(app).get('/health');
  expect(response.status).toBe(200);
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['content-security-policy']).toContain("default-src 'self'");
});
