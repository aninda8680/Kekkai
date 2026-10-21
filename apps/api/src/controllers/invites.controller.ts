/**
 * Invites and Team Management controller.
 * Implements security rules:
 *  - Token rate-limiting
 *  - Role hierarchy enforcement
 *  - Last OWNER protection
 *  - Audit logging for all team/invite actions
 */
import { Request, Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth';
import { getProjectMembership, Role } from '../middleware/rbac';
import { writeAuditLog } from '../middleware/audit';
import * as inviteService from '../services/invites.service';
import prisma from '../db/prisma';

const CreateInviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(['ADMIN', 'DEVELOPER', 'VIEWER']),
  environmentIds: z.array(z.string()).optional(),
});

const UpdateRoleSchema = z.object({
  role: z.enum(['ADMIN', 'DEVELOPER', 'VIEWER', 'OWNER']),
});

export const createInviteHandler = async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  const parsed = CreateInviteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
  }

  const membership = await getProjectMembership(req.user!.id, projectId);
  if (!membership.isMember || !['OWNER', 'ADMIN'].includes(membership.role!)) {
    return res.status(403).json({ error: 'Only OWNER or ADMIN can invite members' });
  }

  try {
    const { invite, token, isResend } = await inviteService.createOrUpdateInvite({
      projectId,
      callerUserId: req.user!.id,
      callerRole: membership.role as Role,
      email: parsed.data.email,
      role: parsed.data.role as Role,
      environmentIds: parsed.data.environmentIds,
    });

    writeAuditLog(req, {
      action: isResend ? 'invite_resent' : 'invite_sent',
      resourceType: 'PROJECT',
      resourceId: projectId,
      projectId,
      metadata: { inviteId: invite.id, role: parsed.data.role, targetEmail: parsed.data.email },
    });

    const webUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    return res.status(201).json({
      message: isResend ? 'Invitation updated' : 'Invitation created successfully',
      isResend,
      invite: {
        id: invite.id,
        email: invite.email,
        role: invite.role,
        status: invite.status,
        expiresAt: invite.expiresAt,
      },
      token, // returned to caller for UI/CLI wrapping
      inviteUrl: `${webUrl}/invite/${token}`,
    });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const listInvitesHandler = async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  const membership = await getProjectMembership(req.user!.id, projectId);
  if (!membership.isMember || !['OWNER', 'ADMIN'].includes(membership.role!)) {
    return res.status(403).json({ error: 'Only OWNER or ADMIN can view invites' });
  }

  try {
    const invites = await inviteService.listPendingInvites(projectId);
    return res.json(
      invites.map((inv: any) => ({
        id: inv.id,
        email: inv.email,
        role: inv.role,
        status: inv.status,
        expiresAt: inv.expiresAt,
        createdAt: inv.createdAt,
        invitedBy: inv.invitedBy,
        environmentIds: inv.environmentIds,
      }))
    );
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const resendInviteHandler = async (req: AuthRequest, res: Response) => {
  const { projectId, inviteId } = req.params;
  const membership = await getProjectMembership(req.user!.id, projectId);
  if (!membership.isMember || !['OWNER', 'ADMIN'].includes(membership.role!)) {
    return res.status(403).json({ error: 'Only OWNER or ADMIN can resend invites' });
  }

  try {
    const { invite, token } = await inviteService.resendInvite(projectId, inviteId, req.user!.id);

    writeAuditLog(req, {
      action: 'invite_resent',
      resourceType: 'PROJECT',
      resourceId: projectId,
      projectId,
      metadata: { inviteId: invite.id, targetEmail: invite.email },
    });

    const webUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    return res.json({
      message: 'Invitation resent successfully',
      invite: {
        id: invite.id,
        email: invite.email,
        role: invite.role,
        status: invite.status,
        expiresAt: invite.expiresAt,
      },
      token,
      inviteUrl: `${webUrl}/invite/${token}`,
    });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const revokeInviteHandler = async (req: AuthRequest, res: Response) => {
  const { projectId, inviteId } = req.params;
  const membership = await getProjectMembership(req.user!.id, projectId);
  if (!membership.isMember || !['OWNER', 'ADMIN'].includes(membership.role!)) {
    return res.status(403).json({ error: 'Only OWNER or ADMIN can revoke invites' });
  }

  try {
    const invite = await inviteService.revokeInvite(projectId, inviteId);

    writeAuditLog(req, {
      action: 'invite_revoked',
      resourceType: 'PROJECT',
      resourceId: projectId,
      projectId,
      metadata: { inviteId: invite.id, targetEmail: invite.email },
    });

    return res.json({ message: 'Invitation revoked successfully' });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const previewInviteHandler = async (req: Request, res: Response) => {
  const { token } = req.params;
  if (!token) return res.status(400).json({ error: 'Token is required' });

  try {
    const preview = await inviteService.getInvitePreview(token);
    return res.json({ invite: preview, ...preview });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const acceptInviteHandler = async (req: AuthRequest, res: Response) => {
  const { token } = req.params;
  if (!token) return res.status(400).json({ error: 'Token is required' });
  if (!req.user?.id) {
    return res.status(401).json({ error: 'Authentication required to accept an invitation' });
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) {
      return res.status(401).json({ error: 'Authenticated user not found' });
    }

    const result = await inviteService.acceptInvite(token, {
      id: user.id,
      email: user.email,
    });

    writeAuditLog(req, {
      action: 'invite_accepted',
      resourceType: 'PROJECT',
      resourceId: result.projectId,
      projectId: result.projectId,
      metadata: { role: result.role },
    });

    return res.json({
      message: 'Invitation accepted successfully',
      projectId: result.projectId,
      projectName: result.projectName,
      projectSlug: result.projectSlug,
      role: result.role,
    });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const declineInviteHandler = async (req: AuthRequest, res: Response) => {
  const { token } = req.params;
  if (!token) return res.status(400).json({ error: 'Token is required' });

  try {
    let userEmail: string | undefined;
    if (req.user?.id) {
      const user = await prisma.user.findUnique({ where: { id: req.user.id } });
      userEmail = user?.email;
    }

    await inviteService.declineInvite(token, userEmail);

    if (req.user?.id) {
      writeAuditLog(req, {
        action: 'invite_declined',
        resourceType: 'PROJECT',
        metadata: { declinedBy: userEmail },
      });
    }

    return res.json({ message: 'Invitation declined successfully' });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const listMembersHandler = async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  const membership = await getProjectMembership(req.user!.id, projectId);
  if (!membership.isMember) {
    return res.status(403).json({ error: 'Access denied: not a member of this project' });
  }

  try {
    const members = await inviteService.getProjectMembers(projectId);
    return res.json(members);
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const updateMemberRoleHandler = async (req: AuthRequest, res: Response) => {
  const { projectId, userId: targetUserId } = req.params;
  const parsed = UpdateRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid role', details: parsed.error.issues });
  }

  const membership = await getProjectMembership(req.user!.id, projectId);
  if (!membership.isMember || !['OWNER', 'ADMIN'].includes(membership.role!)) {
    return res.status(403).json({ error: 'Only OWNER or ADMIN can change member roles' });
  }

  try {
    const updated = await inviteService.updateMemberRole({
      projectId,
      targetUserId,
      newRole: parsed.data.role as Role,
      callerUserId: req.user!.id,
      callerRole: membership.role as Role,
    });

    writeAuditLog(req, {
      action: 'member_role_changed',
      resourceType: 'PROJECT',
      resourceId: projectId,
      projectId,
      metadata: { targetUserId, newRole: parsed.data.role },
    });

    return res.json({ message: 'Member role updated', ...updated });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const removeMemberHandler = async (req: AuthRequest, res: Response) => {
  const { projectId, userId: targetUserId } = req.params;
  const membership = await getProjectMembership(req.user!.id, projectId);
  if (!membership.isMember || !['OWNER', 'ADMIN'].includes(membership.role!)) {
    return res.status(403).json({ error: 'Only OWNER or ADMIN can remove members' });
  }

  try {
    await inviteService.removeMember({
      projectId,
      targetUserId,
      callerUserId: req.user!.id,
      callerRole: membership.role as Role,
    });

    writeAuditLog(req, {
      action: 'member_removed',
      resourceType: 'PROJECT',
      resourceId: projectId,
      projectId,
      metadata: { targetUserId },
    });

    return res.json({ message: 'Member removed successfully' });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const listMyPendingInvitesHandler = async (req: AuthRequest, res: Response) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Authentication required' });
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) return res.status(401).json({ error: 'User not found' });

  const invites = await inviteService.getPendingInvitesForUser(user.email);
  return res.json({
    invites: invites.map((inv: any) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      status: inv.status,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
      project: inv.project,
      invitedBy: inv.invitedBy,
    })),
  });
};

export const acceptMyInviteHandler = async (req: AuthRequest, res: Response) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Authentication required' });
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) return res.status(401).json({ error: 'User not found' });

  const { inviteId } = req.params;
  try {
    const result = await inviteService.acceptInviteById(inviteId, { id: user.id, email: user.email });
    writeAuditLog(req, {
      action: 'invite_accepted',
      resourceType: 'PROJECT',
      resourceId: result.projectId,
      projectId: result.projectId,
      metadata: { role: result.role, acceptedVia: 'website_dashboard' },
    });
    return res.json({ message: 'Invitation accepted successfully', ...result });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

export const declineMyInviteHandler = async (req: AuthRequest, res: Response) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Authentication required' });
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) return res.status(401).json({ error: 'User not found' });

  const { inviteId } = req.params;
  try {
    await inviteService.declineInviteById(inviteId, user.email);
    writeAuditLog(req, {
      action: 'invite_declined',
      resourceType: 'PROJECT',
      metadata: { inviteId, declinedVia: 'website_dashboard' },
    });
    return res.json({ message: 'Invitation declined' });
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
};

