/**
 * Token module — JWT access tokens + opaque refresh tokens.
 *
 * Access tokens: short-lived JWT (15m), carry token_type claim ("web" | "cli").
 * Refresh tokens: opaque random bytes stored HASHED in DB.
 *   - Rotated on every use.
 *   - Reuse of a rotated-out token revokes the entire family (theft signal).
 *
 * NEVER use the encryption KEK as the JWT signing key.
 */
import jwt from 'jsonwebtoken';
import { randomBytes, createHash } from 'node:crypto';

export const JWT_ISSUER = 'cloak-env-api';
export const JWT_AUDIENCE = 'cloak-env-client';

const getJwtSecret = (): string =>
  process.env.JWT_SECRET || 'fallback-dev-secret-do-not-use-in-prod';

export type TokenType = 'web' | 'cli';

export interface TokenContext {
  sessionId?: string;
  deviceId?: string;
}

export interface TokenPayload {
  userId: string;
  tokenType: TokenType;
  jti?: string;
  sessionId?: string;
  deviceId?: string;
}

// ─── Access Tokens (JWT: 15 min for web, persistent for cli) ───────────────────

export const generateAccessToken = (
  userId: string,
  tokenType: TokenType,
  context?: TokenContext
): string => {
  const jti = randomBytes(16).toString('hex');
  const payload: TokenPayload = {
    userId,
    tokenType,
    jti,
    ...(context?.sessionId && { sessionId: context.sessionId }),
    ...(context?.deviceId && { deviceId: context.deviceId }),
  };

  const options: jwt.SignOptions = {
    algorithm: 'HS256',
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  };

  // Web access tokens expire in 15 minutes with cookie refresh.
  // CLI device tokens persist indefinitely on device (like GitHub CLI) until revoked by the user.
  if (tokenType !== 'cli') {
    options.expiresIn = '15m';
  }

  return jwt.sign(payload, getJwtSecret(), options);
};

export const verifyAccessToken = (token: string): TokenPayload => {
  return jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  }) as TokenPayload;
};

// ─── Opaque Refresh Tokens ───────────────────────────────────────────────────

/**
 * Generate a cryptographically random opaque refresh token.
 * Returns the raw token (to be returned to client once) and its SHA-256 hash
 * (to be stored in DB).
 */
export function generateOpaqueRefreshToken(): { raw: string; hash: string } {
  const raw = randomBytes(40).toString('hex');
  const hash = hashToken(raw);
  return { raw, hash };
}

export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/**
 * Generate a new family ID for a login session.
 */
export function generateFamilyId(): string {
  return randomBytes(16).toString('hex');
}
