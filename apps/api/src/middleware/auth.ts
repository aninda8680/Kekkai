/**
 * Auth middleware — P0.6 updated with service token support.
 *
 * Three token types, all validated server-side:
 *   'web'     — issued by web login, expires 15min, no value endpoints
 *   'cli'     — issued by device-code flow, expires 15min (refresh 30d)
 *   'service' — issued by `cloak-env token create`, scoped to one env, read-only
 *
 * tokenType NEVER accepted from client input — always derived from:
 *   - JWT claim for web/cli tokens
 *   - ServiceToken DB lookup for service tokens (identified by cloak-env_svc_ prefix)
 */
import { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import prisma from '../db/prisma';
import { canAccessEnvironmentSecrets } from './rbac';

import { verifyAccessToken } from '../auth/tokens';

export interface AuthUser {
  id: string;
  role?: string;
  tokenType: 'web' | 'cli' | 'service';
  sessionId?: string;
  deviceId?: string;
  // For service tokens — scope restriction
  serviceTokenId?: string;
  serviceProjectId?: string;
  serviceEnvId?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing authorization header' });
  }

  const token = header.slice(7);

  // P0.6: Check if this is a service token (cloak_svc_ or cloak-env_svc_ prefix)
  if (token.startsWith('cloak_svc_') || token.startsWith('cloak-env_svc_')) {
    return handleServiceToken(token, req, res, next);
  }

  // JWT path for web/cli tokens
  let payload: {
    userId: string;
    tokenType: 'web' | 'cli';
    jti?: string;
    sessionId?: string;
    deviceId?: string;
  };

  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  // tokenType MUST come from the JWT — never from the request
  if (!payload.tokenType || !['web', 'cli'].includes(payload.tokenType)) {
    return res.status(401).json({ error: 'Invalid token type claim' });
  }
  if (!payload.userId ||
      (payload.tokenType === 'web' && !payload.sessionId) ||
      (payload.tokenType === 'cli' && !payload.deviceId)) {
    return res.status(401).json({ error: 'Invalid token context' });
  }

  // SEC-A06: Immediate database-backed revocation validation (fail-closed)
  try {
    if (payload.tokenType === 'web' && payload.sessionId) {
      const session = await prisma.webSession.findUnique({
        where: { id: payload.sessionId },
        select: { id: true, userId: true, expiresAt: true },
      });
      if (!session || session.expiresAt < new Date() || session.userId !== payload.userId) {
        return res.status(401).json({ error: 'Session has been revoked or expired' });
      }
    } else if (payload.tokenType === 'cli' && payload.deviceId) {
      const device = await prisma.cliDevice.findUnique({
        where: { id: payload.deviceId },
        select: { id: true, userId: true, revoked: true },
      });
      if (!device || device.revoked || device.userId !== payload.userId) {
        return res.status(401).json({ error: 'Device has been revoked' });
      }
    }
  } catch (dbErr) {
    // Fail-closed on database errors during revocation check
    process.stderr.write('[SECURITY] Error during revocation verification lookup, failing closed\n');
    return res.status(500).json({ error: 'Authentication verification failure' });
  }

  req.user = {
    id: payload.userId,
    role: (payload as any).role || 'USER',
    tokenType: payload.tokenType,
    ...(payload.sessionId && { sessionId: payload.sessionId }),
    ...(payload.deviceId && { deviceId: payload.deviceId }),
  };
  return next();
};

/**
 * Superadmin-only middleware.
 * Validates that the authenticated user possesses the 'SUPERADMIN' role in the database.
 */
export const requireSuperadmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  // Security: Query fresh role from DB to prevent stale token privilege escalation
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { role: true },
  });

  if (!user || user.role !== 'SUPERADMIN') {
    return res.status(403).json({ error: 'Access denied: Superadmin privileges required' });
  }

  req.user.role = 'SUPERADMIN';
  return next();
};

async function handleServiceToken(
  rawToken: string,
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const tokenHash = hashToken(rawToken);
  const serviceToken = await prisma.serviceToken.findUnique({
    where: { tokenHash },
  });

  if (!serviceToken || serviceToken.revoked) {
    return res.status(401).json({ error: 'Invalid service token' });
  }
  if (serviceToken.expiresAt < new Date()) {
    return res.status(401).json({ error: 'Service token expired' });
  }
  if (!serviceToken.scopes.includes('pull')) {
    return res.status(403).json({ error: 'Service token lacks pull scope' });
  }
  const access = await canAccessEnvironmentSecrets(serviceToken.userId, serviceToken.environmentId, 'read_values');
  if (!access.allowed) {
    return res.status(403).json({ error: 'Service token owner no longer has environment access' });
  }

  // Update last used
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress;
  prisma.serviceToken.update({
    where: { id: serviceToken.id },
    data: { lastUsedAt: new Date(), lastIp: ip },
  }).catch(() => { /* fire and forget */ });

  req.user = {
    id: serviceToken.userId,
    tokenType: 'service',
    serviceTokenId: serviceToken.id,
    serviceProjectId: serviceToken.projectId,
    serviceEnvId: serviceToken.environmentId,
  };

  // Deny-by-default: Service tokens are valid ONLY for POST /api/sync/pull
  const cleanUrl = (req.originalUrl || req.url || '').split('?')[0];
  const isSyncPull =
    req.method === 'POST' &&
    (cleanUrl === '/api/sync/pull' || (req.baseUrl === '/api/sync' && req.path === '/pull'));

  if (!isSyncPull) {
    return res.status(403).json({
      error: 'Service tokens cannot perform this action. Valid ONLY for POST /api/sync/pull.',
    });
  }

  return next();
}

/**
 * Middleware — blocks web-session tokens and service tokens from CLI-only endpoints.
 * Use on /reveal and /sync/push.
 */
export const requireCliToken = (req: AuthRequest, res: Response, next: NextFunction) => {
  const tokenType = req.user?.tokenType;
  if (tokenType === 'cli') return next();
  if (tokenType === 'service') {
    return res.status(403).json({
      error: 'Service tokens cannot perform this action. Use a CLI token.',
    });
  }
  return res.status(403).json({
    error: 'This endpoint requires a CLI token. Use `cloak-env login` to authenticate.',
  });
};

/**
 * Middleware — service tokens cannot call administrative or user-only actions.
 */
export const blockServiceTokens = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (req.user?.tokenType === 'service') {
    return res.status(403).json({
      error: 'Service tokens cannot perform this action. Use a CLI token.',
    });
  }
  return next();
};

/**
 * Middleware — scope service tokens to their specific project and environment.
 * Validates requested environment and project match the token scope. Denies web tokens.
 */
export const requireServiceTokenScope = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const tokenType = req.user.tokenType;
  if (tokenType === 'web') {
    return res.status(403).json({
      error: 'This endpoint requires a CLI token or service token.',
    });
  }
  if (tokenType === 'cli') {
    return next();
  }
  if (tokenType === 'service') {
    if (req.method !== 'POST') {
      return res.status(403).json({
        error: 'Service tokens are valid ONLY for POST /api/sync/pull',
      });
    }

    const requestedEnvId = req.body?.environmentId || req.user.serviceEnvId;
    if (!requestedEnvId) {
      return res.status(400).json({ error: 'environmentId required' });
    }

    if (req.user.serviceEnvId && req.user.serviceEnvId !== requestedEnvId) {
      return res.status(403).json({
        error: 'Service token is not scoped to this environment',
      });
    }

    const env = await prisma.environment.findUnique({
      where: { id: requestedEnvId },
      select: { projectId: true },
    });
    if (!env) {
      return res.status(404).json({ error: 'Environment not found' });
    }

    if (req.user.serviceProjectId && req.user.serviceProjectId !== env.projectId) {
      return res.status(403).json({
        error: 'Service token is not scoped to this project',
      });
    }

    return next();
  }

  return res.status(401).json({ error: 'Unauthorized' });
};

export const requireServiceTokenEnvScope = requireServiceTokenScope;
