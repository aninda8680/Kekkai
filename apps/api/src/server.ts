/**
 * CLOAK-ENV API server — P2 updated.
 *
 * Boot order (order matters — do NOT rearrange):
 *  1. Install redacting logger (console scrubbing)
 *  2. Validate all required env vars (Zod, fail fast, never print values)
 *  3. Validate KEK is present and correct length
 *  4. Build Express app with middleware
 *  5. Set trust proxy for Render/Railway (P0.9)
 *  6. Mount routes
 *  7. Global error handler (sanitized errors)
 *  8. Graceful shutdown
 */
import 'dotenv/config';
import { installRedactingLogger, logEvent } from './middleware/redactLogger';

// ① Redacting logger first
installRedactingLogger();

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { z } from 'zod';
import {
  assertRateLimitStoreReady,
  closeRateLimitStore,
  pingRateLimitStore,
} from './middleware/rateLimiter';

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

// ② Validate env vars at boot (fail fast, never print values)
const EnvSchema = z.object({
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid URL'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  MASTER_KEK: z.string().length(64, 'MASTER_KEK must be exactly 64 hex characters').optional(),
  MASTER_KEKS: z.string().optional(),
  ACTIVE_KEK_VERSION: z.string().optional(),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().regex(/^\d+$/, 'PORT must be a numeric port').refine((value) => Number(value) >= 1 && Number(value) <= 65535).optional(),
  ALLOWED_ORIGINS: z.string().optional(),
  FRONTEND_URL: z.string().url().optional(),
  REDIS_URL: z.string().optional(),
  AUDIT_HMAC_KEY: z.string().min(32).optional(),
}).refine(
  (data) => Boolean(data.MASTER_KEK || data.MASTER_KEKS),
  { message: 'Either MASTER_KEK or MASTER_KEKS must be configured', path: ['MASTER_KEK'] }
).refine(
  (data) => data.NODE_ENV !== 'production' || Boolean(data.REDIS_URL && data.ALLOWED_ORIGINS && data.FRONTEND_URL && data.AUDIT_HMAC_KEY),
  { message: 'Production requires REDIS_URL, ALLOWED_ORIGINS, FRONTEND_URL and AUDIT_HMAC_KEY' }
).refine(
  (data) => data.NODE_ENV !== 'production' ||
    (data.AUDIT_HMAC_KEY !== data.MASTER_KEK && data.AUDIT_HMAC_KEY !== data.JWT_SECRET),
  { message: 'AUDIT_HMAC_KEY must be distinct from MASTER_KEK and JWT_SECRET' }
).refine(
  (data) => {
    if (data.NODE_ENV !== 'production' || !data.FRONTEND_URL) return true;
    const url = new URL(data.FRONTEND_URL);
    return url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
  },
  { message: 'Production FRONTEND_URL must be a bare HTTPS origin', path: ['FRONTEND_URL'] }
).refine(
  (data) => {
    if (data.NODE_ENV !== 'production') return true;
    try {
      const dbUrl = new URL(data.DATABASE_URL);
      const sslMode = dbUrl.searchParams.get('sslmode')?.toLowerCase();
      if (!['postgres:', 'postgresql:'].includes(dbUrl.protocol) ||
          !dbUrl.hostname || !dbUrl.username || !dbUrl.password || dbUrl.pathname.length < 2) {
        return false;
      }
      // pg-connection-string can override the Pool's ssl option from URL parameters.
      if (!isLoopbackHost(dbUrl.hostname) &&
          (sslMode !== 'verify-full' || dbUrl.searchParams.has('ssl') || dbUrl.searchParams.has('host'))) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  },
  { message: 'Production remote DATABASE_URL requires sslmode=verify-full and no SSL or host override', path: ['DATABASE_URL'] }
).refine(
  (data) => {
    if (data.NODE_ENV !== 'production' || !data.REDIS_URL) return true;
    try {
      const r = new URL(data.REDIS_URL);
      return r.protocol === 'rediss:' || (r.protocol === 'redis:' && isLoopbackHost(r.hostname));
    } catch {
      return false;
    }
  },
  { message: 'Production remote REDIS_URL must use rediss://', path: ['REDIS_URL'] }
).refine(
  (data) => {
    if (data.NODE_ENV !== 'production' || !data.ALLOWED_ORIGINS) return true;
    const origins = data.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
    if (origins.length === 0) return false;
    return origins.every((o) => {
      if (o === '*') return false;
      try {
        const u = new URL(o);
        return u.protocol === 'https:' || (u.protocol === 'http:' && isLoopbackHost(u.hostname));
      } catch {
        return false;
      }
    });
  },
  { message: 'Production ALLOWED_ORIGINS must be explicit HTTPS origins (no wildcard)', path: ['ALLOWED_ORIGINS'] }
);

const envParsed = EnvSchema.safeParse(process.env);
if (!envParsed.success) {
  process.stderr.write('[CLOAK-ENV BOOT] Invalid environment configuration:\n');
  for (const issue of envParsed.error.issues) {
    process.stderr.write(`  - ${issue.path.join('.')}: ${issue.message}\n`);
  }
  process.exit(1);
}

// ③ Validate KEK (imports trigger validation on module load)
import './crypto/kek';

import authRoutes from './routes/auth.routes';
import oauthRoutes from './routes/oauth.routes';
import projectsRoutes from './routes/projects.routes';
import syncRoutes from './routes/sync.routes';
import auditRoutes from './routes/audit.routes';
import tokensRoutes from './routes/tokens.routes';
import sessionsRoutes from './routes/sessions.routes';
import invitesRoutes from './routes/invites.routes';
import adminRoutes from './routes/admin.routes';
import prisma, { closeDb } from './db/prisma';

const app = express();
const PORT = process.env.PORT || 4000;
const isProduction = process.env.NODE_ENV === 'production';

// ④ Trust proxy — required for correct IP detection on Render/Railway (P0.9)
// Set to 1 (one level of proxy) for standard PaaS reverse proxies.
// Adjust if you have multiple proxy hops (CDN + load balancer = 2).
if (isProduction) app.set('trust proxy', 1);

// ── Security headers ──
app.use(helmet({
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],    // No unsafe-inline — see next.config.ts for full CSP
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      frameSrc: ["'none'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: isProduction ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false, // Allow loading from CDN if needed
}));

// ── CORS — explicit allow-list, never '*' ──
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim());

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('CORS origin not allowed'));
    }
  },
  credentials: true,
}));

app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));
app.use(cookieParser());

// ── Routes ──
app.use('/api/auth', authRoutes);       // Legacy + web auth routes
app.use('/oauth', oauthRoutes);         // Canonical OAuth routes for new CLI
app.use('/api/projects', projectsRoutes);
app.use('/api/sync', syncRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use('/api/invites', invitesRoutes);
app.use('/invites', invitesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', tokensRoutes);  // /api/projects/:projectId/tokens

// ── Health / Readiness ──
app.get('/health', (_req, res) => res.json({ status: 'ok' }));   // Simple alias for CLI doctor
app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
app.get('/readyz', async (_req, res) => {
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB readiness timeout')), 2000)),
    ]);
  } catch {
    return res.status(503).json({ status: 'not ready', db: 'error' });
  }
  const redisOk = await pingRateLimitStore();
  if (!redisOk) {
    return res.status(503).json({ status: 'not ready', db: 'ok', redis: 'error' });
  }
  return res.json({ status: 'ready', db: 'ok', redis: isProduction ? 'ok' : 'skipped' });
});

// ── Global error handler — sanitized errors, no stack traces in production ──
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  if ((err as Error & { status?: number }).status === 413) {
    return res.status(413).json({ error: 'Request body too large' });
  }
  if ((err as Error & { type?: string }).type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid request body' });
  }
  logEvent('error', 'unhandled_request_error', {
    method: req.method,
    path: req.path,
    error: err,
  });
  return res.status(500).json({ error: 'Internal server error' });
});

// ── Graceful shutdown ──
let server: import('node:http').Server | undefined;
if (process.env.NODE_ENV !== 'test') {
  assertRateLimitStoreReady().then(() => {
    server = app.listen(PORT, () => {
      logEvent('info', 'api_server_listening', {
        env: process.env.NODE_ENV || 'development',
        port: Number(PORT),
      });
    });
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    server.requestTimeout = 30_000;
  }).catch(() => {
    logEvent('error', 'rate_limit_store_unavailable');
    process.exit(1);
  });
}

async function gracefulShutdown(signal: string) {
  logEvent('info', 'shutdown_initiated', { signal });

  const closeResourcesAndExit = async () => {
    await Promise.allSettled([closeDb(), closeRateLimitStore()]);
    logEvent('info', 'shutdown_complete');
    process.exit(0);
  };

  if (server) {
    server.close(() => {
      void closeResourcesAndExit();
    });
  } else {
    await closeResourcesAndExit();
  }
  // Force exit after 10 seconds if connections don't drain
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default app;
