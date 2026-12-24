/**
 * Mailer service for sending team invitations and notifications.
 * Never logs raw invite tokens or secrets.
 */
import nodemailer from 'nodemailer';
import { z } from 'zod';

export interface SendInviteEmailParams {
  toEmail: string;
  projectName: string;
  inviterName: string;
  role: string;
  token: string;
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  if (user.length <= 2) return `${user[0]}***@${domain}`;
  return `${user[0]}***${user[user.length - 1]}@${domain}`;
}

export async function sendInviteEmail(params: SendInviteEmailParams): Promise<void> {
  const { toEmail, projectName, token } = params;
  const webUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const maskedToken = `${token.slice(0, 4)}...${token.slice(-4)}`;

  // Outgoing mail dispatch disabled — invitations are created and accepted only on the website.
  console.log(`[invites] Invitation created for ${maskEmail(toEmail)} in '${projectName}' (${webUrl}/invite/${maskedToken})`);
}

export async function sendVerificationEmail(to: string, token: string): Promise<void> {
  const { SMTP_URL, EMAIL_FROM, API_URL, NODE_ENV, PORT } = process.env;
  if (!SMTP_URL && NODE_ENV !== 'production') {
    if (NODE_ENV === 'development') {
      process.stdout.write(`[DEV] Verify your email at http://localhost:${PORT || '4000'}/api/auth/verify-email?token=${token}\n`);
    }
    return;
  }

  const smtp = new URL(SMTP_URL || '');
  const origin = new URL(API_URL || '');
  if (!['smtp:', 'smtps:'].includes(smtp.protocol) || !smtp.hostname || !smtp.username || !smtp.password ||
      (smtp.pathname && smtp.pathname !== '/') || smtp.search || smtp.hash ||
      origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' ||
      origin.search || origin.hash || !z.email().safeParse(EMAIL_FROM).success) {
    throw new Error('Email verification is not configured');
  }

  const secure = smtp.protocol === 'smtps:';
  const transport = nodemailer.createTransport({
    host: smtp.hostname,
    port: smtp.port ? Number(smtp.port) : secure ? 465 : 587,
    secure,
    requireTLS: !secure,
    auth: { user: decodeURIComponent(smtp.username), pass: decodeURIComponent(smtp.password) },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  });
  const link = new URL('/api/auth/verify-email', origin);
  link.searchParams.set('token', token);
  await transport.sendMail({
    from: EMAIL_FROM,
    to,
    subject: 'Verify your Kekkai email address',
    text: `Verify your Kekkai email address within 24 hours:\n\n${link.href}\n\nIf you did not create a Kekkai account, you can ignore this email.`,
  });
}
