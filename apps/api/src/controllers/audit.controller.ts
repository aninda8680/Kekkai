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
    where.user = { email: { contains: user, mode: 'insensitive' } };
  }

  if (since) {
    const sinceDate = new Date(since);
    if (!isNaN(sinceDate.getTime())) {
      where.createdAt = { gte: sinceDate };
    }
  }

  const [logs, total] = await Promise.all([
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
        user: { select: { id: true, email: true, username: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return res.json({
    logs,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
};

export const deleteAuditLogs = async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const projectId = (req.query.projectId as string) || (req.body?.projectId as string);

  if (projectId) {
    const membership = await getProjectMembership(userId, projectId);
    if (!membership.isMember) {
      return res.status(403).json({ error: 'Access denied: not a member of this project' });
    }
    const result = await prisma.auditLog.deleteMany({
      where: { projectId },
    });
    return res.json({ message: 'Project audit logs deleted successfully', count: result.count });
  }

  // Delete all audit logs belonging to this user
  const result = await prisma.auditLog.deleteMany({
    where: { userId },
  });

  return res.json({ message: 'Audit logs cleared successfully', count: result.count });
};

