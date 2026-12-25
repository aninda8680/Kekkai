/**
 * Audit middleware & HMAC-SHA256 Hash Chaining Service.
 *
 * Security Invariants & Guarantees:
 *  1. Hash Chaining: Each row cryptographically binds:
 *     prevHash | chainScope | actorRef | timestamp | action | resourceType | resourceId | resourceKey | truncatedIp | userAgent | metadataHash
 *  2. HMAC-SHA256: Keyed with AUDIT_HMAC_KEY (or MASTER_KEK) so read-only DB access cannot forge hashes.
 *  3. DB-Level Serialization: pg_advisory_xact_lock(hashtext(chainScope)) serializes writes per chainScope to eliminate chain forking.
 *  4. Unique Constraint: (chainScope, prevHash) unique constraint in DB rejects any accidental fork.
 *  5. Pseudonymous actorRef: decoupled from User primary key, preserving historical audit integrity under GDPR/DPDP user deletion.
 *
 * Two write modes:
 *  1. writeAuditLog           — fire-and-forget. Use for non-sensitive metadata reads.
 *  2. writeAuditLogTransactional — awaited, throws on failure. Mandatory for all plaintext access (/sync/pull, /reveal, etc.).
 */
import { Request } from 'express';
import prisma from '../db/prisma';
import { AuthRequest } from './auth';
import crypto from 'node:crypto';

export const GENESIS_HASH = '0000000000000000000000000000000000000000000000000000000000000000';

export interface AuditPayload {
  action: string;
  resourceType?: string;
  resourceId?: string;
  resourceKey?: string;   // key name only — NEVER the secret value
  projectId?: string;
  environmentId?: string;
  metadata?: Record<string, unknown>;
}

type AuditNetwork = Pick<AuthRequest, 'headers'> & Partial<Pick<AuthRequest, 'socket'>>;
type AuditActor = AuditNetwork & { user?: { id: string } };

export function getIp(req: AuditNetwork): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

export function getTruncatedIp(req: AuditNetwork): string {
  const rawIp = getIp(req);
  if (rawIp.includes('.')) {
    const parts = rawIp.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.0`;
    }
  } else if (rawIp.includes(':')) {
    const parts = rawIp.split(':');
    return `${parts.slice(0, 3).join(':')}::`;
  }
  return rawIp;
}

/**
 * Computes canonical HMAC-SHA256 row hash across all 11 security fields.
 */
export function computeAuditRowHash(
  prevHash: string,
  chainScope: string,
  actorRef: string,
  timestamp: string,
  action: string,
  resourceType: string | null | undefined,
  resourceId: string | null | undefined,
  resourceKey: string | null | undefined,
  truncatedIp: string | null | undefined,
  userAgent: string | null | undefined,
  metadataHash: string,
  hmacKey: string
): string {
  const canonicalString = [
    prevHash,
    chainScope,
    actorRef,
    timestamp,
    action,
    resourceType ?? '',
    resourceId ?? '',
    resourceKey ?? '',
    truncatedIp ?? '',
    userAgent ?? '',
    metadataHash ?? '',
  ].join('|');

  return crypto.createHmac('sha256', hmacKey).update(canonicalString).digest('hex');
}

async function createAuditRow(req: AuditActor, payload: AuditPayload, externalTx?: any): Promise<void> {
  if (!req.user?.id) throw new Error('Audit actor required');

  const chainScope = payload.projectId ? `project:${payload.projectId}` : 'global';
  const hmacKey = process.env.AUDIT_HMAC_KEY || (process.env.NODE_ENV !== 'production' ? process.env.MASTER_KEK : undefined);
  if (!hmacKey || hmacKey.length < 32) throw new Error('Audit HMAC key is not configured');

  const executeWithTx = async (tx: any) => {
    // 1. DB-Level Serialization via PostgreSQL transaction advisory lock on chainScope
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${chainScope}))`;

    // 2. Resolve actorRef for user
    let actorRef = 'system';
    if (req.user?.id) {
      const user = await tx.user.findUnique({
        where: { id: req.user.id },
        select: { actorRef: true },
      });
      actorRef = user?.actorRef ?? 'unknown';
    }

    // 3. Get latest hash in this specific chainScope
    const last = await tx.auditLog.findFirst({
      where: { chainScope },
      orderBy: { createdAt: 'desc' },
      select: { rowHash: true },
    });
    const prevHash = last?.rowHash ?? GENESIS_HASH;

    const now = new Date().toISOString();
    const truncatedIp = getTruncatedIp(req);
    const userAgent = req.headers['user-agent'] ?? null;
    const metadataStr = payload.metadata ? JSON.stringify(payload.metadata) : null;
    const metadataHash = metadataStr ? crypto.createHash('sha256').update(metadataStr).digest('hex') : '';

    const rowHash = computeAuditRowHash(
      prevHash,
      chainScope,
      actorRef,
      now,
      payload.action,
      payload.resourceType ?? null,
      payload.resourceId ?? null,
      payload.resourceKey ?? null,
      truncatedIp,
      userAgent,
      metadataHash,
      hmacKey
    );

    await tx.auditLog.create({
      data: {
        userId: req.user?.id,
        actorRef,
        chainScope,
        hashVersion: 2,
        keyVersion: process.env.AUDIT_HMAC_KEY_VERSION || 'v1',
        action: payload.action,
        resourceType: payload.resourceType,
        resourceId: payload.resourceId,
        resourceKey: payload.resourceKey,
        projectId: payload.projectId,
        environmentId: payload.environmentId,
        ipAddress: truncatedIp,
        userAgent,
        metadata: metadataStr,
        prevHash,
        rowHash,
        createdAt: new Date(now),
      },
    });
  };

  if (externalTx) {
    await executeWithTx(externalTx);
  } else {
    await prisma.$transaction(executeWithTx, { maxWait: 10000, timeout: 20000 });
  }
}

/**
 * Fire-and-forget audit write. Errors are logged but not propagated.
 * Use for non-value reads (list secrets, history, project list, etc.).
 */
export function writeAuditLog(req: AuthRequest, payload: AuditPayload): void {
  createAuditRow(req, payload).catch((err) => {
    console.error('[audit] fire-and-forget write failed', payload.action, err?.message);
  });
}

/**
 * Transactional audit write — AWAITED, throws on failure.
 * Use this before returning ANY plaintext value.
 * Caller pattern:
 *   try { await writeAuditLogTransactional(req, payload); }
 *   catch { return res.status(500).json({ error: 'Audit failed — value not returned' }); }
 *   // only decrypt AFTER audit succeeds
 */
export async function writeAuditLogTransactional(req: AuditActor, payload: AuditPayload, tx?: any): Promise<void> {
  await createAuditRow(req, payload, tx);
}

/**
 * Chained audit write for auth/system routes where req.user is not yet populated
 * (e.g. login, refresh, device-code poll) or where an explicit actor userId is known.
 */
export async function writeAuditEventForUser(
  userId: string,
  req: Request,
  payload: AuditPayload,
  tx?: any
): Promise<void> {
  const actorReq = Object.assign(Object.create(Object.getPrototypeOf(req)), req, {
    user: { id: userId, tokenType: 'web' as const },
  }) as AuthRequest;
  await createAuditRow(actorReq, payload, tx);
}

export function writeAuditEventForUserAsync(
  userId: string,
  req: Request,
  payload: AuditPayload
): void {
  writeAuditEventForUser(userId, req, payload).catch((err) => {
    console.error('[audit] fire-and-forget user event failed', payload.action, err?.message);
  });
}

/** Express middleware — attaches audit helper to req for use in controllers. */
export function auditAction(action: string, resourceType?: string) {
  return (req: AuthRequest, _res: any, next: any) => {
    req.auditAction = action;
    req.auditResourceType = resourceType;
    next();
  };
}

// Type augmentation
declare global {
  namespace Express {
    interface Request {
      auditAction?: string;
      auditResourceType?: string;
    }
  }
}
