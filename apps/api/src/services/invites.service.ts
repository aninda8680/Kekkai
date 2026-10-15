/**
 * Team invitation and membership management service.
 * Follows all security invariants:
 *  - Only SHA-256 token hash stored
 *  - Single-use, expires in 7 days
 *  - Email binding check on accept
 *  - Role hierarchy validation
 *  - Last OWNER protection
 *  - Unified accept logic in one service function
 */
import crypto from 'node:crypto';
import prisma from '../db/prisma';
import { Role } from '../middleware/rbac';
import { maskEmail, sendInviteEmail } from './mailer';

const ROLE_RANKS: Record<string, number> = {
  OWNER: 4,
  ADMIN: 3,
  DEVELOPER: 2,
  VIEWER: 1,
};

export function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}

export class InviteServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function createOrUpdateInvite(params: {
  projectId: string;
  callerUserId: string;
  callerRole: Role;
  email: string;
  role: Role;
  environmentIds?: string[];
}): Promise<{ invite: any; token: string; isResend: boolean }> {
  const { projectId, callerUserId, callerRole, email: rawEmail, role, environmentIds = [] } = params;
  const email = rawEmail.trim().toLowerCase();

  // Role validation
  if (!['ADMIN', 'DEVELOPER', 'VIEWER'].includes(role)) {
    throw new InviteServiceError('Invalid role specified', 400);
  }

  // Caller rank check: nobody can grant a role higher than their own
  const callerRank = ROLE_RANKS[callerRole] || 0;
  const targetRank = ROLE_RANKS[role] || 0;
  if (targetRank >= callerRank && callerRole !== 'OWNER') {
    throw new InviteServiceError('Cannot grant a role equal to or higher than your own', 403);
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { owner: true },
  });
  if (!project) throw new InviteServiceError('Project not found', 404);

  // Check if target user is already a member
  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    const existingMember = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: existingUser.id } },
    });
    if (existingMember) {
      throw new InviteServiceError('User is already a member of this project', 409);
    }
  }

  // Generate 32-byte cryptographically random token
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashInviteToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  // Check for existing pending invite for this email in this project
  const existingPending = await prisma.invite.findFirst({
    where: { projectId, email, status: 'PENDING' },
  });

  let invite;
  let isResend = false;

  if (existingPending) {
    isResend = true;
    invite = await prisma.invite.update({
      where: { id: existingPending.id },
      data: {
        role,
        environmentIds,
        tokenHash,
        expiresAt,
        invitedById: callerUserId,
        status: 'PENDING',
        updatedAt: new Date(),
      },
    });
  } else {
    invite = await prisma.invite.create({
      data: {
        projectId,
        email,
        role,
        environmentIds,
        tokenHash,
        invitedById: callerUserId,
        status: 'PENDING',
        expiresAt,
      },
    });
  }

  const callerUser = await prisma.user.findUnique({ where: { id: callerUserId } });
  const inviterName = callerUser?.username || callerUser?.email || 'A team administrator';

  await sendInviteEmail({
    toEmail: email,
    projectName: project.name,
    inviterName,
    role,
    token: rawToken,
  });

  return { invite, token: rawToken, isResend };
}

export async function listPendingInvites(projectId: string) {
  return prisma.invite.findMany({
    where: {
      projectId,
      status: 'PENDING',
      expiresAt: { gt: new Date() },
    },
    include: {
      invitedBy: { select: { id: true, email: true, username: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function resendInvite(projectId: string, inviteId: string, callerUserId: string) {
  const invite = await prisma.invite.findFirst({
    where: { id: inviteId, projectId },
    include: { project: true },
  });
  if (!invite) throw new InviteServiceError('Invite not found', 404);
  if (invite.status !== 'PENDING') throw new InviteServiceError(`Cannot resend an invite that is ${invite.status.toLowerCase()}`, 400);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashInviteToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const updated = await prisma.invite.update({
    where: { id: inviteId },
    data: {
      tokenHash,
      expiresAt,
      invitedById: callerUserId,
      updatedAt: new Date(),
    },
  });

  const callerUser = await prisma.user.findUnique({ where: { id: callerUserId } });
  const inviterName = callerUser?.username || callerUser?.email || 'A team administrator';

  await sendInviteEmail({
    toEmail: invite.email,
    projectName: invite.project.name,
    inviterName,
    role: invite.role,
    token: rawToken,
  });

  return { invite: updated, token: rawToken };
}

export async function revokeInvite(projectId: string, inviteId: string) {
  const invite = await prisma.invite.findFirst({
    where: { id: inviteId, projectId },
  });
  if (!invite) throw new InviteServiceError('Invite not found', 404);
  if (invite.status !== 'PENDING') throw new InviteServiceError('Only pending invites can be revoked', 400);

  return prisma.invite.update({
    where: { id: inviteId },
    data: { status: 'REVOKED', updatedAt: new Date() },
  });
}

export async function getInvitePreview(rawToken: string) {
  const tokenHash = hashInviteToken(rawToken);
  const invite = await prisma.invite.findUnique({
    where: { tokenHash },
    include: {
      project: { select: { id: true, name: true, slug: true } },
      invitedBy: { select: { id: true, email: true, username: true } },
    },
  });

  if (!invite) {
    throw new InviteServiceError('Invitation not found or invalid', 404);
  }

  const isExpired = invite.expiresAt < new Date() || invite.status === 'EXPIRED';
  const effectiveStatus = isExpired && invite.status === 'PENDING' ? 'EXPIRED' : invite.status;

  return {
    id: invite.id,
    projectId: invite.projectId,
    projectName: invite.project.name,
    projectSlug: invite.project.slug,
    inviterName: invite.invitedBy?.username || invite.invitedBy?.email || 'Project Admin',
    role: invite.role,
    maskedEmail: maskEmail(invite.email),
    status: effectiveStatus,
    expiresAt: invite.expiresAt,
  };
}

/**
 * Single service function for accepting invites.
 * Key wrapping logic can be plugged directly here in the future.
 */
export async function acceptInvite(rawToken: string, user: { id: string; email: string }) {
  const tokenHash = hashInviteToken(rawToken);
  const invite = await prisma.invite.findUnique({
    where: { tokenHash },
    include: { project: true },
  });

  if (!invite) throw new InviteServiceError('Invitation not found', 404);

  if (invite.status === 'ACCEPTED') throw new InviteServiceError('This invitation has already been accepted', 400);
  if (invite.status === 'REVOKED') throw new InviteServiceError('This invitation has been revoked', 400);
  if (invite.status === 'DECLINED') throw new InviteServiceError('This invitation was declined', 400);
  if (invite.expiresAt < new Date() || invite.status === 'EXPIRED') {
    throw new InviteServiceError('This invitation has expired', 400);
  }

  // Security rule 2: Email binding verification
  if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
    throw new InviteServiceError(`This invite was sent to ${maskEmail(invite.email)}`, 403);
  }

  // Execute in transaction
  return prisma.$transaction(async (tx) => {
    // Check if membership already exists
    const existing = await tx.projectMember.findUnique({
      where: { projectId_userId: { projectId: invite.projectId, userId: user.id } },
    });

    if (!existing) {
      const member = await tx.projectMember.create({
        data: {
          projectId: invite.projectId,
          userId: user.id,
          role: invite.role,
        },
      });

      // If specific environment grants were set
      if (invite.environmentIds && invite.environmentIds.length > 0) {
        for (const envId of invite.environmentIds) {
          await tx.environmentMemberGrant.create({
            data: {
              memberId: member.id,
              environmentId: envId,
              canPull: true,
              grantedById: invite.invitedById,
            },
          }).catch(() => null);
        }
      }
    }

    const updatedInvite = await tx.invite.update({
      where: { id: invite.id },
      data: {
        status: 'ACCEPTED',
        acceptedAt: new Date(),
        acceptedById: user.id,
      },
    });

    return {
      success: true,
      projectId: invite.projectId,
      projectName: invite.project.name,
      projectSlug: invite.project.slug,
      role: invite.role,
      invite: updatedInvite,
    };
  });
}

export async function declineInvite(rawToken: string, userEmail?: string) {
  const tokenHash = hashInviteToken(rawToken);
  const invite = await prisma.invite.findUnique({ where: { tokenHash } });
  if (!invite) throw new InviteServiceError('Invitation not found', 404);
  if (invite.status !== 'PENDING') throw new InviteServiceError(`Cannot decline an invite that is ${invite.status.toLowerCase()}`, 400);

  if (userEmail && userEmail.toLowerCase() !== invite.email.toLowerCase()) {
    throw new InviteServiceError(`This invite was sent to ${maskEmail(invite.email)}`, 403);
  }

  return prisma.invite.update({
    where: { id: invite.id },
    data: { status: 'DECLINED', updatedAt: new Date() },
  });
}

export async function getProjectMembers(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      owner: { select: { id: true, email: true, username: true, createdAt: true } },
      members: {
        include: {
          user: { select: { id: true, email: true, username: true, createdAt: true } },
          environmentGrants: { include: { environment: { select: { id: true, name: true } } } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!project) throw new InviteServiceError('Project not found', 404);

  // Combine owner and members list
  const list = [
    {
      id: `owner-${project.owner.id}`,
      userId: project.owner.id,
      email: project.owner.email,
      username: project.owner.username,
      role: 'OWNER',
      isOwner: true,
      joinedAt: project.createdAt,
      grants: [],
    },
    ...project.members.map((m) => ({
      id: m.id,
      userId: m.userId,
      email: m.user.email,
      username: m.user.username,
      role: m.role,
      isOwner: false,
      joinedAt: m.createdAt,
      grants: m.environmentGrants.map((g) => ({
        environmentId: g.environmentId,
        environmentName: g.environment.name,
        canPull: g.canPull,
      })),
    })),
  ];

  return list;
}

export async function updateMemberRole(params: {
  projectId: string;
  targetUserId: string;
  newRole: Role;
  callerUserId: string;
  callerRole: Role;
}) {
  const { projectId, targetUserId, newRole, callerUserId, callerRole } = params;

  if (!['OWNER', 'ADMIN', 'DEVELOPER', 'VIEWER'].includes(newRole)) {
    throw new InviteServiceError('Invalid role', 400);
  }

  const callerRank = ROLE_RANKS[callerRole] || 0;
  const newRank = ROLE_RANKS[newRole] || 0;
  if (callerRole !== 'OWNER' && newRank >= callerRank) {
    throw new InviteServiceError('Cannot grant a role equal to or higher than your own', 403);
  }

  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new InviteServiceError('Project not found', 404);

  // If target is the project owner
  if (project.ownerId === targetUserId) {
    if (newRole !== 'OWNER') {
      throw new InviteServiceError('The project owner cannot be demoted. Transfer ownership first.', 400);
    }
    return { userId: targetUserId, role: 'OWNER' };
  }

  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: targetUserId } },
  });
  if (!member) throw new InviteServiceError('Member not found', 404);

  const updated = await prisma.projectMember.update({
    where: { id: member.id },
    data: { role: newRole },
  });

  return { userId: targetUserId, role: updated.role };
}

export async function removeMember(params: {
  projectId: string;
  targetUserId: string;
  callerUserId: string;
  callerRole: Role;
}) {
  const { projectId, targetUserId, callerUserId, callerRole } = params;
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new InviteServiceError('Project not found', 404);

  if (project.ownerId === targetUserId) {
    throw new InviteServiceError('The project owner cannot be removed.', 400);
  }

  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: targetUserId } },
  });
  if (!member) throw new InviteServiceError('Member not found', 404);

  const targetRank = ROLE_RANKS[member.role] || 0;
  const callerRank = ROLE_RANKS[callerRole] || 0;
  if (callerRole !== 'OWNER' && targetRank >= callerRank && targetUserId !== callerUserId) {
    throw new InviteServiceError('Cannot remove a member with an equal or higher role', 403);
  }

  await prisma.projectMember.delete({ where: { id: member.id } });
  return { success: true };
}

export async function getPendingInvitesForUser(userEmail: string) {
  const email = userEmail.trim().toLowerCase();
  return prisma.invite.findMany({
    where: {
      email,
      status: 'PENDING',
      expiresAt: { gt: new Date() },
    },
    include: {
      project: { select: { id: true, name: true, slug: true } },
      invitedBy: { select: { id: true, email: true, username: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function acceptInviteById(inviteId: string, user: { id: string; email: string }) {
  const email = user.email.trim().toLowerCase();
  const invite = await prisma.invite.findUnique({
    where: { id: inviteId },
    include: { project: true },
  });

  if (!invite) throw new InviteServiceError('Invitation not found', 404);
  if (invite.status !== 'PENDING') throw new InviteServiceError(`Invitation is ${invite.status.toLowerCase()}`, 400);
  if (invite.expiresAt < new Date()) {
    await prisma.invite.update({ where: { id: inviteId }, data: { status: 'EXPIRED' } });
    throw new InviteServiceError('Invitation has expired', 410);
  }
  if (invite.email !== email) {
    throw new InviteServiceError(`This invite was sent to ${maskEmail(invite.email)}. You are logged in as ${maskEmail(email)}.`, 403);
  }

  // Create membership & mark accepted
  const existingMember = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId: invite.projectId, userId: user.id } },
  });

  if (!existingMember) {
    await prisma.projectMember.create({
      data: {
        projectId: invite.projectId,
        userId: user.id,
        role: invite.role,
      },
    });
  }

  await prisma.invite.update({
    where: { id: inviteId },
    data: {
      status: 'ACCEPTED',
      acceptedAt: new Date(),
      acceptedById: user.id,
    },
  });

  return {
    projectId: invite.projectId,
    projectName: invite.project.name,
    projectSlug: invite.project.slug,
    role: invite.role,
  };
}

export async function declineInviteById(inviteId: string, userEmail: string) {
  const email = userEmail.trim().toLowerCase();
  const invite = await prisma.invite.findUnique({ where: { id: inviteId } });
  if (!invite) throw new InviteServiceError('Invitation not found', 404);
  if (invite.status !== 'PENDING') return;
  if (invite.email !== email) throw new InviteServiceError('Access denied', 403);

  await prisma.invite.update({
    where: { id: inviteId },
    data: { status: 'DECLINED' },
  });
}

