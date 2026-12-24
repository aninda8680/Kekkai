import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import app from '../server';
import prisma, { closeDb } from '../db/prisma';

const smtp = vi.hoisted(() => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error('TEST_DATABASE_URL is required for email verification tests');
  process.env.DATABASE_URL = databaseUrl;
  return { createTransport: vi.fn(), sendMail: vi.fn() };
});
vi.mock('nodemailer', () => ({ default: { createTransport: smtp.createTransport } }));

const username = `verify-${randomUUID().slice(0, 12)}`;
const signup = { email: `${username}@example.test`, username, password: 'Synthetic-signup-password-1!' };
beforeAll(() => {
  vi.stubEnv('SMTP_URL', 'smtp://user:synthetic-smtp-password@smtp.example.test:587');
  vi.stubEnv('EMAIL_FROM', 'verify@example.test');
  vi.stubEnv('API_URL', 'https://api.example.test');
  smtp.createTransport.mockReturnValue({ sendMail: smtp.sendMail });
});

afterAll(async () => {
  try {
    await prisma.user.deleteMany({ where: { email: signup.email } });
  } finally {
    await closeDb();
    vi.unstubAllEnvs();
  }
});

test('registration can retry mail delivery and consumes the confirmation link once', async () => {
  smtp.sendMail.mockRejectedValueOnce(new Error('Synthetic SMTP outage')).mockResolvedValueOnce({});

  const failed = await request(app).post('/api/auth/register').send(signup).expect(503);
  expect(failed.body.error).toMatch(/Retry registration/);
  const account = await prisma.user.findUniqueOrThrow({ where: { email: signup.email } });
  expect(account.emailVerified).toBe(false);
  expect(account.emailVerifyToken).toBeTruthy();

  await request(app).post('/api/auth/register').send({ ...signup, password: 'Incorrect-password' }).expect(409);
  expect(smtp.sendMail).toHaveBeenCalledTimes(1);
  const retried = await request(app).post('/api/auth/register').send(signup).expect(200);
  expect(retried.body.user.id).toBe(account.id);
  expect(retried.body.user.emailVerifyToken).toBeUndefined();

  expect(smtp.createTransport).toHaveBeenLastCalledWith(expect.objectContaining({ secure: false, requireTLS: true }));
  const message = smtp.sendMail.mock.calls[1][0];
  expect(message.to).toBe(signup.email);
  const link = new URL(message.text.match(/https:\/\/[^\s]+/)[0]);
  expect(link.origin).toBe('https://api.example.test');
  expect(link.pathname).toBe('/api/auth/verify-email');
  expect(link.searchParams.get('token')).toBe(account.emailVerifyToken);

  const route = link.pathname + link.search;
  await request(app).get(route).expect('Cache-Control', 'no-store').expect(200);
  await request(app).get(route).expect(400);
  const verified = await prisma.user.findUniqueOrThrow({ where: { id: account.id } });
  expect(verified.emailVerified).toBe(true);
  expect(verified.emailVerifyToken).toBeNull();
});
