/**
 * Projects controller — list, create, get project details, team management.
 */
import { Response } from 'express';
import { z } from 'zod';
import prisma from '../db/prisma';
import { AuthRequest } from '../middleware/auth';
import { getProjectMembership, ROLES_THAT_CAN_WRITE } from '../middleware/rbac';
import { writeAuditLog } from '../middleware/audit';

const CreateProjectSchema = z.object({
  name: z.string().min(1).max(128),
  slug: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase with hyphens').optional(),
  environments: z.array(z.string().min(1).max(64)).optional(),
});

const InviteMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(['ADMIN', 'DEVELOPER', 'VIEWER']),
});

export const getProjects = async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const projects = await prisma.project.findMany({
    where: {
      OR: [{ ownerId: userId }, { members: { some: { userId } } }],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      ownerId: true,
      createdAt: true,
      updatedAt: true,
      environments: {
        select: {
          id: true,
          name: true,
          _count: { select: { secrets: { where: { deletedAt: null } } } },
        },
      },
      _count: { select: { members: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return res.json(
    projects.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      ownerId: p.ownerId,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      environments: p.environments.map((e) => ({
        id: e.id,
        name: e.name,
        secretCount: e._count.secrets,
      })),
      memberCount: p._count.members,
    }))
  );
};

export const createProject = async (req: AuthRequest, res: Response) => {
  const parsed = CreateProjectSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });

  const { name, environments } = parsed.data;
  let slug = parsed.data.slug;

  if (!slug) {
    slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!slug) slug = 'project';
  }

  let existing = await prisma.project.findUnique({ where: { slug } });
  if (existing) {
    if (parsed.data.slug) {
      return res.status(409).json({ error: 'Slug already taken' });
    }
    slug = `${slug}-${Math.random().toString(36).substring(2, 6)}`;
  }

  const envList = environments && environments.length > 0
    ? environments.map((e) => e.trim().toLowerCase()).filter(Boolean)
    : ['development', 'staging', 'production'];

  const uniqueEnvs = Array.from(new Set(envList));

  const project = await prisma.project.create({
    data: {
      name,
      slug,
      ownerId: req.user!.id,
      environments: {
        create: uniqueEnvs.map((envName) => ({
          name: envName,
          protected: envName === 'production',
        })),
      },
    },
    include: { environments: true },
  });

  await writeAuditLog(req, {
    action: 'PROJECT_CREATED',
    resourceType: 'PROJECT',
    resourceId: project.id,
    projectId: project.id,
    metadata: { name: project.name, slug: project.slug },
  });

  return res.status(201).json(project);
};

export const getProject = async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  const membership = await getProjectMembership(req.user!.id, projectId);
  if (!membership.isMember) return res.status(403).json({ error: 'Access denied' });

  const project = await prisma.project.findUnique({
    where: { id: membership.projectId },
    include: {
      environments: { include: { _count: { select: { secrets: true } } } },
      members: { include: { user: { select: { id: true, email: true, username: true } } } },
    },
  });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  return res.json({
    id: project.id,
    name: project.name,
    slug: project.slug,
    ownerId: project.ownerId,
    createdAt: project.createdAt,
    environments: project.environments.map((e) => ({
      id: e.id,
      name: e.name,
      protected: e.protected,
      secretCount: e._count.secrets,
    })),
    members: project.members.map((m) => ({ userId: m.userId, role: m.role, user: m.user })),
    myRole: membership.role,
  });
};

export const updateProject = async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  const project = await prisma.project.findFirst({
    where: { OR: [{ id: projectId }, { slug: projectId }] },
  });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const membership = await getProjectMembership(req.user!.id, project.id);
  if (!membership.isMember || membership.role !== 'OWNER') {
    return res.status(403).json({ error: 'Only the project OWNER can rename or modify the project' });
  }

  const parsed = z.object({
    name: z.string().min(1).max(128).optional(),
    slug: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });

  const updated = await prisma.project.update({
    where: { id: project.id },
    data: parsed.data,
  });

  await writeAuditLog(req, {
    action: 'PROJECT_UPDATED',
    resourceType: 'PROJECT',
    resourceId: project.id,
    projectId: project.id,
    metadata: parsed.data,
  });

  return res.json(updated);
};

export const deleteProject = async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  const project = await prisma.project.findFirst({
    where: { OR: [{ id: projectId }, { slug: projectId }] },
  });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const membership = await getProjectMembership(req.user!.id, project.id);
  if (!membership.isMember || membership.role !== 'OWNER') {
    return res.status(403).json({ error: 'Only the project OWNER can delete the project' });
  }

  await prisma.project.delete({ where: { id: project.id } });

  await writeAuditLog(req, {
    action: 'PROJECT_DELETED',
    resourceType: 'PROJECT',
    resourceId: project.id,
    projectId: project.id,
    metadata: { name: project.name, slug: project.slug },
  });

  return res.json({ message: `Project '${project.name}' deleted successfully` });
};

export const checkProjectAccess = async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) return res.status(401).json({ error: 'User not found' });

  const project = await prisma.project.findFirst({
    where: { OR: [{ id: projectId }, { slug: projectId }] },
  });
  if (!project) return res.json({ isMember: false, hasPendingInvite: false });

  const host = (process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const membership = await getProjectMembership(user.id, project.id);
  if (membership.isMember) {
    return res.json({
      isMember: true,
      projectId: project.id,
      projectName: project.name,
      projectSlug: project.slug,
      role: membership.role,
      webUrl: `${host}/dashboard/projects/${project.id}`,
    });
  }

  const invite = await prisma.invite.findFirst({
    where: {
      projectId: project.id,
      email: user.email.toLowerCase(),
      status: 'PENDING',
      expiresAt: { gt: new Date() },
    },
  });

  return res.json({
    isMember: false,
    hasPendingInvite: Boolean(invite),
  });
};

