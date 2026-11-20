/**
 * RBAC helper — P0.5 updated with protected environment access control.
 *
 * Rules:
 *  - OWNER/ADMIN: always access all environments, including protected.
 *  - DEVELOPER: access non-protected environments freely.
 *               Access protected environments ONLY with explicit EnvironmentMemberGrant.canPull.
 *  - VIEWER: metadata-only access; never receives values (enforced at route layer).
 *
 * Never trusts a projectId or role claim from the client JWT.
 */
import prisma from '../db/prisma';

export type Role = 'OWNER' | 'ADMIN' | 'DEVELOPER' | 'VIEWER';

export interface MembershipResult {
  isMember: boolean;
  role: Role | null;
  projectId: string;
  memberId: string | null;  // ProjectMember.id — needed for grant lookups
}

export async function getProjectMembership(
  userId: string,
  projectId: string
): Promise<MembershipResult> {
  const project = await prisma.project.findFirst({
    where: { OR: [{ id: projectId }, { slug: projectId }] },
    include: { members: { where: { userId } } },
  });

  if (!project) return { isMember: false, role: null, projectId, memberId: null };

  if (project.ownerId === userId) {
    return { isMember: true, role: 'OWNER', projectId: project.id, memberId: null };
  }

  const member = project.members[0];
  if (!member) return { isMember: false, role: null, projectId: project.id, memberId: null };

  return { isMember: true, role: member.role as Role, projectId: project.id, memberId: member.id };
}

export async function getProjectIdFromEnvironment(
  environmentId: string
): Promise<string | null> {
  const env = await prisma.environment.findUnique({ where: { id: environmentId } });
  return env?.projectId ?? null;
}

/**
 * P0.5: Check if a user can access a protected environment.
 * OWNER/ADMIN: always yes.
 * DEVELOPER: only if they have an explicit EnvironmentMemberGrant with canPull=true.
 * VIEWER: never (metadata only, enforced at route).
 */
export async function canAccessProtectedEnvironment(
  userId: string,
  environmentId: string,
  role: Role
): Promise<boolean> {
  if (role === 'OWNER' || role === 'ADMIN') return true;
  if (role === 'VIEWER') return false;
  if (role !== 'DEVELOPER') return false;

  // Find the ProjectMember for this user in the project that owns this environment
  const env = await prisma.environment.findUnique({
    where: { id: environmentId },
    select: { projectId: true },
  });
  if (!env) return false;

  const member = await prisma.projectMember.findFirst({
    where: { userId, projectId: env.projectId },
  });
  if (!member) return false;

  const grant = await prisma.environmentMemberGrant.findUnique({
    where: { memberId_environmentId: { memberId: member.id, environmentId } },
  });

  return grant?.canPull === true;
}

/**
 * Unified permission check for environment access:
 * - OWNER: full access
 * - ADMIN: full access
 * - DEVELOPER: read/write non-protected environments; protected environments require grant
 * - VIEWER: metadata only (cannot read values, cannot write)
 */
export async function canAccessEnvironmentSecrets(
  userId: string,
  environmentId: string,
  accessType: 'read_values' | 'read_metadata' | 'write'
): Promise<{ allowed: boolean; reason?: string }> {
  const env = await prisma.environment.findUnique({
    where: { id: environmentId },
    select: { id: true, name: true, protected: true, projectId: true },
  });
  if (!env) return { allowed: false, reason: 'Environment not found' };

  const membership = await getProjectMembership(userId, env.projectId);
  if (!membership.isMember || !membership.role) {
    return { allowed: false, reason: 'Access denied: not a member of this project' };
  }

  const { role } = membership;

  // OWNER and ADMIN have full access
  if (role === 'OWNER' || role === 'ADMIN') {
    return { allowed: true };
  }

  // VIEWER can only access metadata
  if (role === 'VIEWER') {
    if (accessType === 'read_metadata') {
      return { allowed: true };
    }
    return { allowed: false, reason: 'VIEWER role cannot view secret values or modify secrets' };
  }

  // DEVELOPER checks
  if (role === 'DEVELOPER') {
    const isProtected = env.protected || env.name.toLowerCase() === 'production';
    if (!isProtected) {
      return { allowed: true };
    }

    const hasAccess = await canAccessProtectedEnvironment(userId, environmentId, 'DEVELOPER');
    if (!hasAccess) {
      return {
        allowed: false,
        reason: `Access denied: explicit grant required for protected environment '${env.name}'`,
      };
    }

    return { allowed: true };
  }

  return { allowed: false, reason: 'Access denied' };
}

export const ROLES_THAT_CAN_WRITE: Role[] = ['OWNER', 'ADMIN', 'DEVELOPER'];
export const ROLES_THAT_CAN_READ: Role[] = ['OWNER', 'ADMIN', 'DEVELOPER', 'VIEWER'];
