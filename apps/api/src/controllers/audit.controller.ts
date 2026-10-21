/**
 * Audit controller — paginated audit log retrieval.
 * Filterable by project, user, action type. No values ever included.
 */
import { Response } from 'express';
import { z } from 'zod';
import prisma from '../db/prisma';
import { AuthRequest } from '../middleware/auth';
import { getProjectMembership } from '../middleware/rbac';

const AuditQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  user: z.string().optional(),
  action: z.string().optional(),
  key: z.string().optional(),
  environmentId: z.string().uuid().optional(),
  since: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(50),
});

export const getAuditLogs = async (req: AuthRequest, res: Response) => {
  const parsed = AuditQuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid query', details: parsed.error.issues });

  const { projectId, userId, user, action, key, environmentId, since, page, limit } = parsed.data;

  // If filtering by project, verify membership
  if (projectId) {
    const membership = await getProjectMembership(req.user!.id, projectId);
    if (!membership.isMember) return res.status(403).json({ error: 'Access denied' });
  }

  const where: any = {
    ...(projectId && { projectId }),
    ...(userId && { userId }),
    ...(environmentId && { environmentId }),
    ...(action && { action }),
    ...(key && { resourceKey: key }),
    // Non-admins can only see their own logs unless filtering by project they belong to
    ...(!projectId && { userId: req.user!.id }),
  };

  if (user) {
    const matchingUsers = await prisma.user.findMany({
      where: { email: { contains: user, mode: 'insensitive' } },
      select: { id: true, actorRef: true },
    });
    const ids = matchingUsers.map((u) => u.id);
    const refs = matchingUsers.map((u) => u.actorRef);
    where.OR = [
      { userId: { in: ids } },
      { actorRef: { in: refs } },
    ];
  }

  if (since) {
    const sinceDate = new Date(since);
    if (!isNaN(sinceDate.getTime())) {
      where.createdAt = { gte: sinceDate };
    }
  }

  const [rawLogs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        action: true,
        resourceType: true,
        resourceId: true,
        resourceKey: true,
        projectId: true,
        environmentId: true,
        ipAddress: true,
        createdAt: true,
        userId: true,
        actorRef: true,
        prevHash: true,
        rowHash: true,
        chainScope: true,
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  // Enrich with user profile if user still exists (GDPR decoupling: deleted users return null)
  const actorRefs = rawLogs.map((l) => l.actorRef).filter((r): r is string => Boolean(r));
  const userIds = rawLogs.map((l) => l.userId).filter((id): id is string => Boolean(id));

  const existingUsers = (actorRefs.length > 0 || userIds.length > 0)
    ? await prisma.user.findMany({
        where: {
          OR: [
            ...(userIds.length > 0 ? [{ id: { in: userIds } }] : []),
            ...(actorRefs.length > 0 ? [{ actorRef: { in: actorRefs } }] : []),
          ],
        },
        select: { id: true, email: true, username: true, actorRef: true },
      })
    : [];

  const userById = new Map(existingUsers.map((u) => [u.id, u]));
  const userByRef = new Map(existingUsers.map((u) => [u.actorRef, u]));

  const logs = rawLogs.map((log) => {
    const userMatch = (log.actorRef && userByRef.get(log.actorRef)) || (log.userId && userById.get(log.userId));
    return {
      ...log,
      user: userMatch ? { id: userMatch.id, email: userMatch.email, username: userMatch.username } : null,
    };
  });

  return res.json({
    logs,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
};

