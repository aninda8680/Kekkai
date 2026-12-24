/**
 * Rate limiter — P0.9 updated.
 *
 * Changes from Phase 1:
 *  1. Uses Redis store via ioredis (Upstash-compatible) when REDIS_URL is set.
 *     Falls back to memory store with a warning for local dev.
 *  2. Express `trust proxy` must be set in server.ts for correct IP detection.
 *  3. Key function: authenticated → userId prefix, unauthenticated → IP.
 *  4. Service tokens have their own higher bucket (they're for CI, not interactive).
 */
import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';

function keyGenerator(req: Request & { user?: { id: string; tokenType?: string } }): string {
  const ip = req.ip || 'unknown';
  if (req.user?.id) {
    // Authenticated: key on userId to prevent IP rotation bypasses
    return `user:${req.user.id}`;
  }
  return `ip:${ip}`;
}

function serviceKeyGenerator(req: Request & { user?: { id: string } }): string {
  if (req.user?.id) return `svc:${req.user.id}`;
  return `ip:${req.ip || 'unknown'}`;
}

// Production requires a shared store; a Redis outage fails requests closed.
let redisClient: {
  ping: () => Promise<string>;
  quit: () => Promise<void>;
  disconnect: () => Promise<void>;
  isOpen?: boolean;
} | null = null;

function createStore() {
  if (process.env.NODE_ENV === 'test') return { store: undefined, ready: Promise.resolve() };
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('REDIS_URL is required for production rate limiting');
    }
    return { store: undefined, ready: Promise.resolve() };
  }

  // Dynamic import for optional Redis dependency (redis package v4+)
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { createClient } = require('redis');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { RedisStore } = require('rate-limit-redis');
    let initialConnected = false;
    const client = createClient({
      url: redisUrl,
      pingInterval: 60_000,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 3000,
        reconnectStrategy: (retries: number) => {
          if (!initialConnected && retries >= 2) {
            return new Error('Redis initial connection failed');
          }
          if (retries >= 10) {
            return new Error('Redis reconnect limit exceeded');
          }
          return Math.min(retries * 200, 3000);
        },
      },
    });
    client.on('ready', () => {
      initialConnected = true;
    });
    client.on('error', () => { /* readiness and store operations fail closed */ });
    redisClient = client;
    const ready = client.connect().then(() => {
      initialConnected = true;
    });
    return {
      store: new RedisStore({
        sendCommand: async (...args: string[]) => {
          await ready;
          return client.sendCommand(args);
        },
      }),
      ready,
    };
  } catch {
    if (process.env.NODE_ENV === 'production') throw new Error('Redis rate limiter initialization failed');
    return { store: undefined, ready: Promise.resolve() };
  }
}

const { store, ready } = createStore();
export async function assertRateLimitStoreReady(): Promise<void> { await ready; }

export async function pingRateLimitStore(): Promise<boolean> {
  if (process.env.NODE_ENV !== 'production') return true;
  if (!redisClient) return false;
  try {
    const res = await Promise.race([
      redisClient.ping(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 2000)),
    ]);
    return res === 'PONG';
  } catch {
    return false;
  }
}

export async function closeRateLimitStore(): Promise<void> {
  if (!redisClient) return;
  try {
    if (redisClient.isOpen) {
      await redisClient.quit();
    }
  } catch {
    try {
      await redisClient.disconnect();
    } catch { /* ignore on shutdown */ }
  }
}

const sharedOpts = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8' as const,
  legacyHeaders: false,
  validate: false, // Prevents express-rate-limit from throwing IPv6 validation errors
  store,
  skip: () => process.env.NODE_ENV === 'test',
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Too many requests. Please slow down.' });
  },
};

/** Auth endpoints — tightest limit, keyed on IP (unauthenticated). */
export const authLimiter = rateLimit({
  ...sharedOpts,
  max: 10,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (req) => `auth:${req.ip}`,
});

/** Secret reveal — CLI only; separate bucket per user. */
export const revealLimiter = rateLimit({
  ...sharedOpts,
  max: 30,
  keyGenerator: (req) => `reveal:${keyGenerator(req as any)}`,
});

/** Sync push/pull — CLI interactive; generous for normal dev flow. */
export const syncLimiter = rateLimit({
  ...sharedOpts,
  max: 200,     // raised from 60 — cloak-env run on every dev restart must not trip this
  keyGenerator: (req) => `sync:${keyGenerator(req as any)}`,
});

/** Service token endpoints — separate bucket, higher limit for CI automation. */
export const serviceTokenLimiter = rateLimit({
  ...sharedOpts,
  max: 500,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (req) => `svc:${serviceKeyGenerator(req as any)}`,
});

/** General API — all other authenticated endpoints. */
export const generalLimiter = rateLimit({
  ...sharedOpts,
  max: 300,
  keyGenerator: (req) => `api:${keyGenerator(req as any)}`,
});

/** Device-code approval — per-user, tight. */
export const deviceApproveLimiter = rateLimit({
  ...sharedOpts,
  max: 10,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (req) => `device-approve:${keyGenerator(req as any)}`,
});

/** Step-up password verification — per-user, independent of IP authLimiter. */
export const verifyPasswordLimiter = rateLimit({
  ...sharedOpts,
  max: 15,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (req) => `verify-pwd:${keyGenerator(req as any)}`,
});

/** Invite preview & accept/decline endpoints — rate-limited by IP. */
export const inviteLimiter = rateLimit({
  ...sharedOpts,
  max: 30,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (req) => `invite:${req.ip || 'unknown'}`,
});

