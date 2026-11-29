import { Response } from 'express';
import { z } from 'zod';
import prisma from '../db/prisma';
import { AuthRequest } from '../middleware/auth';
import { writeAuditLogTransactional } from '../middleware/audit';
import { getActiveKekVersion } from '../crypto/kek';

export const getAdminStats = async (req: AuthRequest, res: Response) => {
  try {
    const [
      totalUsers,
      totalSuperadmins,
      totalProjects,
      totalEnvironments,
      totalSecrets,
      totalAuditEvents,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'SUPERADMIN' } }),
      prisma.project.count(),
      prisma.environment.count(),
      prisma.secret.count({ where: { deletedAt: null } }),
      prisma.auditLog.count(),
    ]);

    return res.json({
      stats: {
        totalUsers,
        totalSuperadmins,
        totalProjects,
        totalEnvironments,
        totalSecrets,
        totalAuditEvents,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve admin stats' });
  }
};

export const getAdminUsers = async (req: AuthRequest, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const skip = (page - 1) * limit;

    const whereClause: any = {};
    if (search) {
      whereClause.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { username: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [users, totalCount] = await Promise.all([
      prisma.user.findMany({
        where: whereClause,
        select: {
          id: true,
          email: true,
          username: true,
          role: true,
          emailVerified: true,
          lockedUntil: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              projects: true,
              memberships: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.user.count({ where: whereClause }),
    ]);

    return res.json({
      users: users.map((u) => ({
        ...u,
        isLocked: !!(u.lockedUntil && u.lockedUntil > new Date()),
        ownedProjectsCount: u._count.projects,
        membershipsCount: u._count.memberships,
      })),
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to list users' });
  }
};

const UpdateRoleSchema = z.object({
  role: z.enum(['USER', 'SUPERADMIN']),
});

export const updateUserRole = async (req: AuthRequest, res: Response) => {
  const { userId } = req.params;
  const parsed = UpdateRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid role. Must be USER or SUPERADMIN.' });
  }

  const { role } = parsed.data;

  try {
    const targetUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Safety: prevent demoting the last superadmin
    if (targetUser.role === 'SUPERADMIN' && role === 'USER') {
      const superadminCount = await prisma.user.count({ where: { role: 'SUPERADMIN' } });
      if (superadminCount <= 1) {
        return res.status(400).json({ error: 'Cannot demote the only remaining superadmin.' });
      }
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { role },
      select: { id: true, email: true, username: true, role: true },
    });

    await writeAuditLogTransactional(req, {
      action: 'SUPERADMIN_UPDATED_USER_ROLE',
      resourceType: 'User',
      resourceId: targetUser.id,
      metadata: { oldRole: targetUser.role, newRole: role, targetEmail: targetUser.email },
    });

    return res.json({
      message: `User role updated to ${role}`,
      user: updated,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to update user role' });
  }
};

const ToggleLockSchema = z.object({
  locked: z.boolean(),
});

export const toggleUserLock = async (req: AuthRequest, res: Response) => {
  const { userId } = req.params;
  const parsed = ToggleLockSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid payload. "locked" boolean required.' });
  }

  const { locked } = parsed.data;

  try {
    const targetUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (targetUser.id === req.user!.id) {
      return res.status(400).json({ error: 'You cannot lock your own account.' });
    }

    const lockedUntil = locked ? new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000) : null;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        lockedUntil,
        failedLoginAttempts: locked ? 999 : 0,
      },
      select: { id: true, email: true, username: true, lockedUntil: true },
    });

    await writeAuditLogTransactional(req, {
      action: locked ? 'SUPERADMIN_LOCKED_USER' : 'SUPERADMIN_UNLOCKED_USER',
      resourceType: 'User',
      resourceId: targetUser.id,
      metadata: { targetEmail: targetUser.email },
    });

    return res.json({
      message: locked ? 'User account locked' : 'User account unlocked',
      user: {
        ...updated,
        isLocked: locked,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to toggle user lock status' });
  }
};

export const getAdminProjects = async (req: AuthRequest, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const skip = (page - 1) * limit;

    const [projects, totalCount] = await Promise.all([
      prisma.project.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          kekVersion: true,
          createdAt: true,
          updatedAt: true,
          owner: {
            select: { id: true, email: true, username: true },
          },
          _count: {
            select: {
              environments: true,
              members: true,
              serviceTokens: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.project.count(),
    ]);

    return res.json({
      projects: projects.map((p) => ({
        ...p,
        environmentsCount: p._count.environments,
        membersCount: p._count.members,
        serviceTokensCount: p._count.serviceTokens,
      })),
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve admin projects' });
  }
};

export const getAdminAuditLogs = async (req: AuthRequest, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 30));
    const skip = (page - 1) * limit;

    const [logs, totalCount] = await Promise.all([
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.auditLog.count(),
    ]);

    return res.json({
      logs,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to fetch global audit logs' });
  }
};

export const getAdminSystemInfo = async (req: AuthRequest, res: Response) => {
  try {
    let dbStatus = 'healthy';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'unreachable';
    }

    return res.json({
      system: {
        nodeVersion: process.version,
        platform: process.platform,
        uptimeSeconds: Math.floor(process.uptime()),
        memoryUsage: process.memoryUsage(),
        databaseStatus: dbStatus,
        activeKekVersion: getActiveKekVersion(),
        environment: process.env.NODE_ENV || 'development',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to retrieve system info' });
  }
};

export const deleteAdminUser = async (req: AuthRequest, res: Response) => {
  const { userId } = req.params;

  try {
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        projects: { select: { id: true, name: true } },
      },
    });

    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Safety: Cannot delete own account
    if (targetUser.id === req.user!.id) {
      return res.status(400).json({ error: 'You cannot delete your own account from the admin panel.' });
    }

    // Safety: Prevent deleting the only remaining superadmin
    if (targetUser.role === 'SUPERADMIN') {
      const superadminCount = await prisma.user.count({ where: { role: 'SUPERADMIN' } });
      if (superadminCount <= 1) {
        return res.status(400).json({ error: 'Cannot delete the only remaining superadmin.' });
      }
    }

    // Transactionally clean up user and any non-cascading relations
    await prisma.$transaction(async (tx) => {
      // 1. Delete CLI devices associated with the user
      await tx.cliDevice.deleteMany({ where: { userId } });

      // 2. Delete projects owned by the user (cascades environments, secrets, tokens, members)
      await tx.project.deleteMany({ where: { ownerId: userId } });

      // 3. Delete the user (cascades refreshTokens, webSessions, memberships, serviceTokens, invites)
      await tx.user.delete({ where: { id: userId } });
    });

    // Write chained audit log entry
    await writeAuditLogTransactional(req, {
      action: 'SUPERADMIN_DELETED_USER',
      resourceType: 'User',
      resourceId: targetUser.id,
      metadata: {
        deletedEmail: targetUser.email,
        deletedUsername: targetUser.username,
        deletedRole: targetUser.role,
        ownedProjectsDeleted: targetUser.projects.map((p) => ({ id: p.id, name: p.name })),
      },
    });

    return res.json({
      message: `User @${targetUser.username || targetUser.email} was permanently deleted from the database.`,
      deletedUserId: targetUser.id,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to delete user' });
  }
};
