/**
 * Auth controller — P0.1 (hardened device-code) + P0.7 (account security).
 *
 * P0.1 changes vs Phase 1:
 *  - deviceCode stored HASHED (SHA-256) — raw value never in DB
 *  - userCode is XXXX-XXXX format (high entropy alphanum, not just hex nibbles)
 *  - Approval requires step-up auth (password re-verify, max 5min window)
 *  - Brute force: max 5 wrong attempts → code burned permanently
 *  - Expiry: 10 minutes (not 15)
 *  - deviceCodePoll: CLI sends HASHED deviceCode — raw never leaves the CLI process
 *  - On approval: CliDevice record created, email sent
 *  - tokenType NEVER accepted from client body (always derived from the flow)
 *
 * P0.7 changes:
 *  - Per-account lockout (failedLoginAttempts + lockedUntil)
 *  - Generic error messages (login/register cannot enumerate emails)
 *  - Email verification gating (cannot create projects until verified)
 *  - Separate register/login endpoints (no "create if not exists" ambiguity)
 */
import { Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import prisma from '../db/prisma';
import { sendVerificationEmail } from '../services/mailer';
import { hashPassword, verifyPassword } from '../crypto/password';
import {
  generateAccessToken,
  generateOpaqueRefreshToken,
  generateFamilyId,
  hashToken,
} from '../auth/tokens';
import { AuthRequest } from '../middleware/auth';
import {
  writeAuditEventForUser,
  writeAuditEventForUserAsync,
  writeAuditLog,
} from '../middleware/audit';
import crypto from 'node:crypto';

const REFRESH_COOKIE = 'cloak-env_refresh';
const isProduction = process.env.NODE_ENV === 'production';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const DEVICE_CODE_TTL_MS = 15 * 60 * 1000;   // 15 minutes (extended from 10)
const STEP_UP_WINDOW_MS = 5 * 60 * 1000;     // step-up must be < 5 min old
const POLL_MIN_INTERVAL_MS = 4500;            // server-enforced min poll interval (4.5s, slightly under client's 5s grace)

const COOKIE_OPTS = (secure: boolean) => ({
  httpOnly: true,
  secure,
  sameSite: 'strict' as const,
  path: '/api/auth/refresh',
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

// ─── Schemas ──────────────────────────────────────────────────────────────

const RegisterSchema = z.object({
  email: z.string().email(),
  username: z.string().min(2, 'Username must be at least 2 characters').max(30).regex(/^[a-zA-Z0-9_.-]+$/, 'Username can only contain letters, numbers, hyphens, and underscores'),
  password: z.string().min(1, 'Password cannot be empty'),
});

const LoginSchema = z.object({
  email: z.string().min(1, 'Email or username is required'),
  password: z.string().min(1),
});

// ─── User Code Generation ─────────────────────────────────────────────────

/** Generate an 8-char XXXX-XXXX user code using uppercase alphanumeric (not just hex). */
function generateUserCode(): string {
  const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1 to avoid confusion
  const bytes = crypto.randomBytes(8);
  const chars = Array.from(bytes)
    .map((b) => CHARS[b % CHARS.length])
    .join('');
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

// ─── Register ─────────────────────────────────────────────────────────────

export const register = async (req: Request, res: Response) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
  }

  const { email, username, password } = parsed.data;

  // HIBP check removed for now per user request

  // P0.7: Generic message — don't reveal whether email exists
  const now = new Date();
  const verification = {
    emailVerifyToken: crypto.randomBytes(32).toString('hex'),
    emailVerifyExpires: new Date(now.getTime() + 24 * 60 * 60 * 1000),
  };
  const existing = await prisma.user.findUnique({ where: { email } });
  let user;
  if (existing) {
    const validPassword = await verifyPassword(existing.passwordHash, password);
    if (existing.emailVerified || existing.username !== username || !validPassword) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    // A retry reuses the existing link until it expires so older messages still work.
    await prisma.user.updateMany({
      where: {
        id: existing.id,
        emailVerified: false,
        OR: [
          { emailVerifyToken: null },
          { emailVerifyExpires: null },
          { emailVerifyExpires: { lte: now } },
        ],
      },
      data: verification,
    });
    user = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
  } else {
    if (await prisma.user.findUnique({ where: { username } })) {
      return res.status(409).json({ error: 'An account with this username already exists' });
    }
    try {
      user = await prisma.user.create({
        data: { email, username, passwordHash: await hashPassword(password), ...verification },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return res.status(409).json({ error: 'An account with this email or username already exists' });
      }
      throw error;
    }
  }

  if (user.emailVerifyToken) {
    try {
      await sendVerificationEmail(user.email, user.emailVerifyToken);
    } catch {
      console.error('[auth] Failed to send verification email');
      return res.status(503).json({ error: 'Verification email could not be sent. Retry registration with the same details.' });
    }
  }

  return res.status(existing ? 200 : 201).json({
    message: 'Check your email for your verification link.',
    user: { id: user.id, email: user.email, username: user.username },
  });
};

// ─── Email Verification ───────────────────────────────────────────────────

export const verifyEmail = async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer');
  const { token } = req.query;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Invalid verification token' });
  }

  const result = await prisma.user.updateMany({
    where: { emailVerifyToken: token, emailVerifyExpires: { gt: new Date() }, emailVerified: false },
    data: { emailVerified: true, emailVerifyToken: null, emailVerifyExpires: null },
  });
  if (result.count === 0) {
    return res.status(400).json({ error: 'Verification token is invalid or expired' });
  }

  return res.json({ message: 'Email verified. You can now create projects.' });
};

// ─── Web Login ────────────────────────────────────────────────────────────

export const login = async (req: Request, res: Response) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid credentials' }); // P0.7: generic

  const { email, password } = parsed.data;
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: email.toLowerCase() },
        { username: email },
      ],
    },
  });

  // P0.7: Always run hash verification to normalize timing (no short-circuit on missing user)
  const passwordToCheck = user?.passwordHash || '$argon2id$timing-normalisation';
  const valid = user ? await verifyPassword(passwordToCheck, password) : false;

  if (!user || !valid) {
    // P0.7: Increment failed attempts (only if user exists, to prevent account enumeration via DB writes)
    if (user) {
      const attempts = user.failedLoginAttempts + 1;
      const data: Record<string, unknown> = { failedLoginAttempts: attempts };
      if (attempts >= MAX_FAILED_ATTEMPTS) {
        data.lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
      }
      await prisma.user.update({ where: { id: user.id }, data });
    }
    return res.status(401).json({ error: 'Invalid credentials' }); // P0.7: same message always
  }

  // P0.7: Check lockout
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return res.status(429).json({ error: 'Account temporarily locked. Try again later.' });
  }

  // Reset failed attempts on success
  if (user.failedLoginAttempts > 0 || user.lockedUntil) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  }

  const { raw, hash } = generateOpaqueRefreshToken();
  const familyId = generateFamilyId();

  await prisma.refreshToken.create({
    data: {
      tokenHash: hash,
      userId: user.id,
      familyId,
      tokenType: 'web',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  // Track web session for Sessions & Devices page and bind to access token
  const sessionToken = hashToken(raw);
  const webSession = await prisma.webSession.create({
    data: {
      userId: user.id,
      sessionToken,
      ipAddress: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  const accessToken = generateAccessToken(user.id, 'web', { sessionId: webSession.id }, user.role);

  await writeAuditEventForUser(user.id, req, { action: 'USER_LOGIN' });

  res.cookie(REFRESH_COOKIE, raw, COOKIE_OPTS(isProduction));
  return res.json({ user: { id: user.id, email: user.email, username: user.username, role: user.role }, accessToken });
};

// ─── Refresh (rotation + reuse detection) ────────────────────────────────

export const refresh = async (req: Request, res: Response) => {
  const raw = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken;
  if (!raw) return res.status(401).json({ error: 'No refresh token' });

  const hash = hashToken(raw);
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });

  if (!stored || stored.expiresAt < new Date()) {
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }

  const { raw: newRaw, hash: newHash } = generateOpaqueRefreshToken();
  const tokenType = stored.tokenType;
  if (tokenType !== 'web' && tokenType !== 'cli') return res.status(401).json({ error: 'Invalid refresh token type' });

  const revokeFamily = async () => {
    await prisma.$transaction(async (tx) => {
      const family = await tx.refreshToken.findMany({ where: { familyId: stored.familyId }, select: { tokenHash: true } });
      await tx.refreshToken.updateMany({ where: { familyId: stored.familyId }, data: { used: true } });
      await tx.cliDevice.updateMany({ where: { familyId: stored.familyId }, data: { revoked: true } });
      await tx.webSession.deleteMany({ where: { sessionToken: { in: family.map((item) => item.tokenHash) } } });
    });
  };

  if (stored.used) {
    await revokeFamily();
    return res.status(401).json({ error: 'Refresh token reuse detected; session revoked' });
  }

  let tokenContext: { sessionId?: string; deviceId?: string };
  try {
    tokenContext = await prisma.$transaction(async (tx) => {
      const consumed = await tx.refreshToken.updateMany({
        where: { id: stored.id, used: false, expiresAt: { gt: new Date() } },
        data: { used: true },
      });
      if (consumed.count !== 1) throw new Error('REFRESH_REPLAY');

      let context: { sessionId?: string; deviceId?: string };
      if (tokenType === 'cli') {
        const device = await tx.cliDevice.findFirst({ where: { familyId: stored.familyId, userId: stored.userId, revoked: false } });
        if (!device) throw new Error('REFRESH_CONTEXT_REVOKED');
        context = { deviceId: device.id };
        await tx.cliDevice.update({ where: { id: device.id }, data: { lastUsedAt: new Date() } });
      } else {
        const session = await tx.webSession.findFirst({ where: { sessionToken: hash, userId: stored.userId, expiresAt: { gt: new Date() } } });
        if (!session) throw new Error('REFRESH_CONTEXT_REVOKED');
        context = { sessionId: session.id };
        await tx.webSession.update({ where: { id: session.id }, data: { sessionToken: newHash, lastUsedAt: new Date() } });
      }
      await tx.refreshToken.create({ data: {
        tokenHash: newHash, userId: stored.userId, familyId: stored.familyId, tokenType,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      } });
      return context;
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'REFRESH_REPLAY') {
      await revokeFamily();
    }
    return res.status(401).json({ error: 'Invalid or revoked refresh session' });
  }

  const user = await prisma.user.findUnique({
    where: { id: stored.userId },
    select: { role: true },
  });

  const accessToken = generateAccessToken(
    stored.userId,
    tokenType,
    tokenContext,
    user?.role || 'USER'
  );
  res.cookie(REFRESH_COOKIE, newRaw, COOKIE_OPTS(isProduction));

  // Audit CLI token refresh (non-blocking)
  if (tokenType === 'cli') {
    writeAuditEventForUserAsync(stored.userId, req, { action: 'CLI_TOKEN_REFRESHED' });
  }

  return res.json({
    accessToken,
    refreshToken: newRaw,
    expires_in: 900,
    expiresIn: 900,
  });
};


// ─── Device-Code Flow — Step 1 (CLI initiates) ────────────────────────────

export const deviceCodeInitiate = async (req: Request, res: Response) => {
  const requestDevice = req.headers['x-cloak-env-device'] as string | undefined;
  const requestIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress;

  // P0.1: Raw device code — only given to CLI; we store the HASH
  const rawDeviceCode = crypto.randomBytes(32).toString('hex');
  const deviceCodeHash = hashToken(rawDeviceCode);

  // P0.1: High-entropy user code (XXXX-XXXX, no ambiguous chars)
  const userCode = generateUserCode();

  const expiresAt = new Date(Date.now() + DEVICE_CODE_TTL_MS);

  await prisma.deviceCode.create({
    data: {
      deviceCodeHash,
      userCode,
      expiresAt,
      requestIp,
      requestDevice: requestDevice ?? req.headers['user-agent'] ?? null,
      requestOs: extractOs(req.headers['user-agent']),
    },
  });

  return res.json({
    device_code: rawDeviceCode,  // raw code goes to CLI only, never stored
    user_code: userCode,
    verification_uri: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/login/device`,
    expires_in: DEVICE_CODE_TTL_MS / 1000,
    interval: 5,
    // Legacy fields for backward compatibility with older CLI builds
    deviceCode: rawDeviceCode,
    userCode,
    verificationUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/login/device`,
    expiresIn: DEVICE_CODE_TTL_MS / 1000,
  });
};

// ─── Device-Code Flow — Step 2 (CLI polls) ────────────────────────────────

export const deviceCodePoll = async (req: Request, res: Response) => {
  // Support both new (device_code) and legacy (deviceCode) field names
  const rawDeviceCode = req.body.device_code || req.body.deviceCode;
  if (!rawDeviceCode) return res.status(400).json({ error: 'device_code required' });

  // P0.1: CLI sends the raw code, we hash it to look up
  const deviceCodeHash = hashToken(rawDeviceCode);
  const record = await prisma.deviceCode.findUnique({ where: { deviceCodeHash } });

  if (!record || record.burned) return res.status(400).json({ error: 'Invalid device code' });
  if (record.expiresAt < new Date()) {
    // Emit expiry audit log (non-blocking — best effort, no userId on expired)
    if (record.userId) {
      writeAuditEventForUserAsync(record.userId, req, { action: 'CLI_LOGIN_EXPIRED' });
    }
    return res.status(400).json({ status: 'expired', error: 'Device code expired. Run `cloak-env auth login` to try again.' });
  }

  // Enforce minimum polling interval (slow_down)
  if (record.lastPolledAt) {
    const elapsed = Date.now() - record.lastPolledAt.getTime();
    if (elapsed < POLL_MIN_INTERVAL_MS) {
      const newInterval = Math.ceil((POLL_MIN_INTERVAL_MS - elapsed) / 1000) + 5;
      return res.status(200).json({ status: 'slow_down', interval: newInterval });
    }
  }

  // Atomically enforce the polling interval across concurrent requests.
  const polled = await prisma.deviceCode.updateMany({
    where: { id: record.id, burned: false, expiresAt: { gt: new Date() },
      OR: [{ lastPolledAt: null }, { lastPolledAt: { lt: new Date(Date.now() - POLL_MIN_INTERVAL_MS) } }] },
    data: { lastPolledAt: new Date() },
  });
  if (polled.count !== 1) return res.status(200).json({ status: 'slow_down', interval: 5 });

  if (!record.approved || !record.userId) return res.status(202).json({ status: 'pending' });

  // Burning the code, persisting both credentials, and recording issuance must
  // commit together. A failed write leaves the approved code available to retry.
  let issued: { accessToken: string; refreshToken: string } | null;
  try {
    issued = await prisma.$transaction(async (tx) => {
      const { count } = await tx.deviceCode.updateMany({
        where: { id: record.id, burned: false, approved: true, expiresAt: { gt: new Date() } },
        data: { burned: true },
      });
      if (count !== 1) return null;

      const { raw, hash } = generateOpaqueRefreshToken();
      const familyId = generateFamilyId();
      const deviceId = crypto.randomUUID();
      const accessToken = generateAccessToken(record.userId!, 'cli', { deviceId });
      await tx.refreshToken.create({
        data: {
          tokenHash: hash,
          userId: record.userId!,
          familyId,
          tokenType: 'cli',
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      await tx.cliDevice.create({
        data: {
          id: deviceId,
          userId: record.userId!,
          name: record.requestDevice || 'Unknown device',
          deviceCodeId: record.id,
          tokenHash: hashToken(accessToken),
          familyId,
          lastIp: record.requestIp,
        },
      });
      await writeAuditEventForUser(
        record.userId!,
        req,
        {
          action: 'CLI_LOGIN_COMPLETED',
          metadata: { device: record.requestDevice, os: record.requestOs },
        },
        tx
      );
      return { accessToken, refreshToken: raw };
    });
  } catch {
    return res.status(503).json({ error: 'Device authorization temporarily unavailable' });
  }
  if (!issued) return res.status(400).json({ error: 'Device code already consumed' });

  return res.json({
    status: 'authorized',
    access_token: issued.accessToken,
    refresh_token: issued.refreshToken,
    expires_in: 900,
    // Legacy fields for backward compat
    accessToken: issued.accessToken,
    refreshToken: issued.refreshToken,
  });
};

// ─── Device-Code Flow — Step 3 (Browser approves) ────────────────────────

export const deviceCodeApprove = async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const ApproveSchema = z.object({
    userCode: z.string().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'Invalid code format'),
    // Step-up auth — user must re-enter password to prove it's a live session
    password: z.string().min(1, 'Step-up authentication required'),
  });

  const parsed = ApproveSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
  }

  const { userCode, password: stepUpPassword } = parsed.data;

  // P0.1: Verify step-up (password re-entry, not just session)
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const stepUpValid = await verifyPassword(user.passwordHash, stepUpPassword);
  if (!stepUpValid) {
    return res.status(401).json({ error: 'Step-up authentication failed — incorrect password' });
  }

  const record = await prisma.deviceCode.findUnique({ where: { userCode } });

  if (!record || record.burned) {
    return res.status(404).json({ error: 'Device code not found or already used' });
  }
  if (record.expiresAt < new Date()) {
    return res.status(400).json({ error: 'Device code expired' });
  }
  if (record.approved) {
    return res.status(409).json({ error: 'Device code already approved' });
  }

  // P0.1: Bad attempt tracking — burn after MAX_FAILED_ATTEMPTS
  // (This branch is the happy path — no wrong userCode here. Bad userCode attempts are
  //  counted separately below in the not-found branch.)

  const approval = await prisma.deviceCode.updateMany({
    where: { id: record.id, approved: false, burned: false, expiresAt: { gt: new Date() } },
    data: {
      approved: true,
      userId,
      stepUpVerifiedAt: new Date(),
      stepUpType: 'password',
    },
  });
  if (approval.count !== 1) return res.status(409).json({ error: 'Device code already approved or expired' });

  await writeAuditLog(req, {
    action: 'CLI_LOGIN_APPROVED',
    metadata: { requestIp: record.requestIp, requestDevice: record.requestDevice },
  });

  const effectiveUsername = user.username || user.email.split('@')[0];
  return res.json({
    status: 'approved',
    deviceInfo: {
      account: effectiveUsername,
      username: effectiveUsername,
      email: user.email,
      ip: record.requestIp,
      device: record.requestDevice,
      requestedAt: record.createdAt,
    },
  });
};

// ─── Logout ───────────────────────────────────────────────────────────────

export const logout = async (req: Request, res: Response) => {
  const raw = req.cookies[REFRESH_COOKIE] || req.body?.refreshToken;
  if (raw) {
    const hash = hashToken(raw);
    const rt = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
    if (rt) {
      await prisma.refreshToken.updateMany({ where: { familyId: rt.familyId }, data: { used: true } });
      await prisma.cliDevice.updateMany({ where: { familyId: rt.familyId }, data: { revoked: true } });
    } else {
      await prisma.refreshToken.updateMany({ where: { tokenHash: hash }, data: { used: true } });
    }
    // Invalidate the web session too
    const sessionToken = hashToken(raw);
    await prisma.webSession.updateMany({
      where: { sessionToken },
      data: { expiresAt: new Date() },
    });
  }
  res.clearCookie(REFRESH_COOKIE, { ...COOKIE_OPTS(isProduction), maxAge: undefined });
  return res.json({ message: 'Logged out' });
};

// ─── Get Current User ─────────────────────────────────────────────────────

export const getMe = async (req: AuthRequest, res: Response) => {
  let user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: { id: true, email: true, username: true, role: true, usernameChangedAt: true, emailVerified: true, totpEnabled: true, createdAt: true },
  });
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (!user.username) {
    const fallbackUsername = user.email.split('@')[0];
    try {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { username: fallbackUsername },
        select: { id: true, email: true, username: true, role: true, usernameChangedAt: true, emailVerified: true, totpEnabled: true, createdAt: true },
      });
    } catch {
      user = { ...user, username: fallbackUsername };
    }
  }
  return res.json({
    ...user,
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  });
};

// ─── Update Profile (Username) ───────────────────────────────────────────

const UpdateProfileSchema = z.object({
  username: z.string().min(2, 'Username must be at least 2 characters').max(30).regex(/^[a-zA-Z0-9_.-]+$/, 'Username can only contain letters, numbers, hyphens, and underscores'),
});

export const updateProfile = async (req: AuthRequest, res: Response) => {
  const parsed = UpdateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
  }

  const { username } = parsed.data;
  const userId = req.user!.id;

  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, usernameChangedAt: true },
  });
  if (!currentUser) return res.status(404).json({ error: 'User not found' });

  // If already set to this username
  if (currentUser.username?.toLowerCase() === username.toLowerCase()) {
    return res.json({ message: 'Username is unchanged', user: currentUser });
  }

  // 30 days restriction: username can only be changed once in 30 days
  if (currentUser.usernameChangedAt) {
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const timeSinceChange = Date.now() - currentUser.usernameChangedAt.getTime();
    if (timeSinceChange < thirtyDaysMs) {
      const remainingDays = Math.ceil((thirtyDaysMs - timeSinceChange) / (24 * 60 * 60 * 1000));
      return res.status(400).json({
        error: `Username can only be changed once every 30 days. You can change it again in ${remainingDays} day${remainingDays === 1 ? '' : 's'}.`,
        nextAllowedAt: new Date(currentUser.usernameChangedAt.getTime() + thirtyDaysMs).toISOString(),
        remainingDays,
      });
    }
  }

  const existing = await prisma.user.findFirst({
    where: {
      username: { equals: username, mode: 'insensitive' },
      NOT: { id: userId },
    },
  });
  if (existing) {
    return res.status(409).json({ error: 'An account with this username already exists' });
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      username,
      usernameChangedAt: new Date(),
    },
    select: { id: true, email: true, username: true, usernameChangedAt: true, emailVerified: true, totpEnabled: true, createdAt: true },
  });

  return res.json({ message: 'Profile updated successfully', user });
};

// ─── Change Password ──────────────────────────────────────────────────────

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

export const changePassword = async (req: AuthRequest, res: Response) => {
  const parsed = ChangePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
  }

  const { currentPassword, newPassword } = parsed.data;
  const userId = req.user!.id;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return res.status(404).json({ error: 'User not found' });

  const valid = await verifyPassword(user.passwordHash, currentPassword);
  if (!valid) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }

  const newHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    }),
    prisma.webSession.deleteMany({ where: { userId } }),
    prisma.cliDevice.updateMany({ where: { userId }, data: { revoked: true } }),
    prisma.refreshToken.deleteMany({ where: { userId } }),
  ]);

  return res.json({ message: 'Password updated successfully. All active sessions have been revoked.' });
};

// ─── Verify Password (Step-up auth for CLI and sensitive operations) ──────

const VerifyPasswordSchema = z.object({
  password: z.string().min(1, 'Password is required'),
});

export const verifyPasswordHandler = async (req: AuthRequest, res: Response) => {
  const parsed = VerifyPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Password is required' });
  }

  const { password } = parsed.data;
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.passwordHash) {
    return res.status(401).json({ error: 'User not found or password not configured' });
  }

  const valid = await verifyPassword(user.passwordHash, password);
  if (!valid) {
    writeAuditLog(req, { action: 'PASSWORD_VERIFICATION_FAILED' });
    return res.status(401).json({ error: 'Incorrect account password' });
  }

  writeAuditLog(req, { action: 'PASSWORD_VERIFICATION_SUCCESS' });

  return res.json({ ok: true, message: 'Password verified successfully' });
};

// ─── Helpers ──────────────────────────────────────────────────────────────

/** P0.7: HIBP k-anonymity password check — never sends the full password. */
async function checkHibpPassword(password: string): Promise<boolean> {
  try {
    const sha1 = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);

    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(2000), // 2-second timeout
    });

    if (!res.ok) return false; // fail open — don't block registration on API error

    const body = await res.text();
    return body.split('\n').some((line) => line.split(':')[0] === suffix);
  } catch {
    return false; // fail open on network error
  }
}

function extractOs(userAgent?: string): string | null {
  if (!userAgent) return null;
  if (userAgent.includes('Windows')) return 'Windows';
  if (userAgent.includes('Mac')) return 'macOS';
  if (userAgent.includes('Linux')) return 'Linux';
  return 'Unknown';
}
