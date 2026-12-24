'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createProjectInvite,
  resendProjectInvite,
  revokeProjectInvite,
  updateProjectMemberRole,
  removeProjectMember,
} from '@/app/actions';
import { TypedConfirmationModal } from '@/components/TypedConfirmationModal';
import { copyToClipboard } from '@/components/copy-utils';

interface Member {
  id: string;
  projectId: string;
  userId: string;
  role: 'OWNER' | 'ADMIN' | 'DEVELOPER' | 'VIEWER';
  createdAt?: string;
  user: {
    id: string;
    email: string;
    username?: string;
  };
}

interface PendingInvite {
  id: string;
  projectId: string;
  email: string;
  role: 'ADMIN' | 'DEVELOPER' | 'VIEWER';
  status: string;
  expiresAt: string;
  createdAt: string;
  invitedBy?: {
    id: string;
    email: string;
    username?: string;
  };
}

interface Environment {
  id: string;
  name: string;
}

interface CurrentUser {
  id: string;
  email: string;
  username?: string;
}

export function MembersClient({
  projectId,
  initialMembers,
  initialInvites,
  environments,
  currentUser,
}: {
  projectId: string;
  initialMembers: Member[];
  initialInvites: PendingInvite[];
  environments: Environment[];
  currentUser: CurrentUser | null;
}) {
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>(initialMembers);
  const [invites, setInvites] = useState<PendingInvite[]>(initialInvites);

  // Invite modal state
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<PendingInvite['role']>('DEVELOPER');
  const [selectedEnvIds, setSelectedEnvIds] = useState<string[]>([]);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [generatedLink, setGeneratedLink] = useState<{ url: string; email: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Confirmation / action states
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState('');

  // Determine current user's role in this project
  const currentMember = members.find(
    (m) => m.userId === currentUser?.id || m.user?.email === currentUser?.email
  );
  const currentUserRole = currentMember?.role || 'VIEWER';
  const canManage = currentUserRole === 'OWNER' || currentUserRole === 'ADMIN';

  // Count owners to prevent removing or demoting last owner
  const ownerCount = members.filter((m) => m.role === 'OWNER').length;

  const handleToggleEnv = (envId: string) => {
    setSelectedEnvIds((prev) =>
      prev.includes(envId) ? prev.filter((id) => id !== envId) : [...prev, envId]
    );
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError('');
    setInviteSuccess('');
    setGeneratedLink(null);
    setInviteLoading(true);

    const res = await createProjectInvite(
      projectId,
      inviteEmail,
      inviteRole,
      selectedEnvIds.length > 0 ? selectedEnvIds : undefined
    );
    setInviteLoading(false);

    if (res.error) {
      setInviteError(res.error);
    } else {
      const fullUrl = res.inviteUrl
        ? (res.inviteUrl.startsWith('http') ? res.inviteUrl : `${window.location.origin}${res.inviteUrl}`)
        : res.token
        ? `${window.location.origin}/invite/${res.token}`
        : '';

      if (fullUrl) {
        setGeneratedLink({ url: fullUrl, email: inviteEmail });
      }

      setInviteSuccess(
        `Invite ${res.isResend ? 'updated' : 'created'} for ${inviteEmail}. No email is sent. Share the link below with the user, or they can accept directly from their dashboard.`
      );
      setInviteEmail('');
      setInviteRole('DEVELOPER');
      setSelectedEnvIds([]);
      router.refresh();
      // Reload pending invites in local state
      if (res.invite) {
        setInvites((prev) => [res.invite, ...prev.filter((i) => i.id !== res.invite.id)]);
      }
    }
  };

  const handleGetInviteLink = async (inviteId: string, email: string) => {
    setActionLoading(`link-${inviteId}`);
    setGeneralError('');
    const res = await resendProjectInvite(projectId, inviteId);
    setActionLoading(null);

    if (res.error) {
      setGeneralError(res.error);
    } else {
      const fullUrl = res.inviteUrl
        ? (res.inviteUrl.startsWith('http') ? res.inviteUrl : `${window.location.origin}${res.inviteUrl}`)
        : res.token
        ? `${window.location.origin}/invite/${res.token}`
        : '';

      if (fullUrl) {
        setGeneratedLink({ url: fullUrl, email });
        setIsInviteOpen(true);
      }
      router.refresh();
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!confirm('Are you sure you want to revoke this invitation?')) return;
    setActionLoading(`revoke-${inviteId}`);
    setGeneralError('');
    const res = await revokeProjectInvite(projectId, inviteId);
    setActionLoading(null);

    if (res.error) {
      setGeneralError(res.error);
    } else {
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      router.refresh();
    }
  };

  const handleRoleChange = async (member: Member, newRole: Member['role']) => {
    if (member.role === 'OWNER' && newRole !== 'OWNER' && ownerCount <= 1) {
      alert('Cannot change the role of the last remaining Owner.');
      return;
    }
    if (currentUserRole !== 'OWNER' && newRole === 'OWNER') {
      alert('Only an Owner can transfer or grant Ownership.');
      return;
    }

    setActionLoading(`role-${member.userId}`);
    setGeneralError('');
    const res = await updateProjectMemberRole(projectId, member.userId, newRole);
    setActionLoading(null);

    if (res.error) {
      setGeneralError(res.error);
    } else {
      setMembers((prev) =>
        prev.map((m) => (m.userId === member.userId ? { ...m, role: newRole } : m))
      );
      router.refresh();
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return;
    setGeneralError('');
    const res = await removeProjectMember(projectId, memberToRemove.userId);
    if (res.error) {
      setGeneralError(res.error);
    } else {
      setMembers((prev) => prev.filter((m) => m.userId !== memberToRemove.userId));
      router.refresh();
    }
    setMemberToRemove(null);
  };

  return (
    <div className="space-y-8">
      {/* General Alert */}
      {generalError && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 font-mono text-xs pixel-corners flex items-center justify-between">
          <span>{generalError}</span>
          <button
            onClick={() => setGeneralError('')}
            className="text-text-muted hover:text-text-primary uppercase text-[10px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Invite Member Modal */}
      {isInviteOpen && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4 backdrop-blur-xs">
          <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners max-w-lg w-full overflow-hidden">
            <div className="h-9 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
              <span className="font-mono text-[11px] text-text-muted uppercase tracking-wider">
                members // invite-collaborator
              </span>
              <button
                onClick={() => {
                  setIsInviteOpen(false);
                  setInviteError('');
                  setInviteSuccess('');
                }}
                className="text-text-muted hover:text-text-primary font-mono text-xs"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSendInvite} className="p-6 space-y-4">
              <h3 className="text-xl font-display font-extrabold uppercase text-text-primary tracking-tight">
                Invite Team Member
              </h3>
              <p className="text-text-secondary text-xs font-sans">
                Invitations are managed directly on the website (no email is sent). Generate a shareable link or the user can accept it directly from their dashboard.
              </p>

              {generatedLink && (
                <div className="p-4 bg-brand-soft border-2 border-brand-primary pixel-corners space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold uppercase text-brand-dark">
                      ✓ Shareable Invite Link
                    </span>
                    <span className="font-mono text-[10px] text-brand-dark/70 uppercase">Website Only</span>
                  </div>
                  <p className="text-xs text-text-secondary">
                    Copy and send this link directly to <strong className="text-text-primary">{generatedLink.email}</strong>. They can also accept it on their dashboard.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={generatedLink.url}
                      className="w-full bg-bg-surface border border-border-primary font-mono text-xs px-2.5 py-2 pixel-corners select-all"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const success = await copyToClipboard(generatedLink.url);
                        if (success) {
                          setCopiedLink(true);
                          setTimeout(() => setCopiedLink(false), 2000);
                        }
                      }}
                      className="font-mono text-xs font-bold uppercase bg-brand-primary hover:bg-brand-bright text-white px-3.5 py-2 border-brutal shadow-xs pixel-corners cursor-pointer shrink-0"
                    >
                      {copiedLink ? 'Copied!' : 'Copy Link'}
                    </button>
                  </div>
                </div>
              )}

              {inviteError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 font-mono text-xs pixel-corners">
                  {inviteError}
                </div>
              )}

              {inviteSuccess && (
                <div className="p-3 bg-brand-soft border border-brand-primary/30 text-brand-dark font-mono text-xs pixel-corners">
                  {inviteSuccess}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-mono text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@company.com"
                  className="w-full bg-bg-primary border border-border-primary px-3.5 py-2.5 text-text-primary placeholder:text-text-muted font-mono text-xs focus:outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary pixel-corners"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-mono text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as PendingInvite['role'])}
                  className="w-full bg-bg-primary border border-border-primary px-3.5 py-2.5 text-text-primary font-mono text-xs focus:outline-none focus:border-brand-primary pixel-corners"
                >
                  <option value="VIEWER">VIEWER (Read-only metadata, no secret values)</option>
                  <option value="DEVELOPER">DEVELOPER (Read & write secrets in permitted environments)</option>
                  {currentUserRole === 'OWNER' && (
                    <option value="ADMIN">ADMIN (Manage environments, members, secrets, tokens)</option>
                  )}
                </select>
              </div>

              {environments && environments.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <label className="block font-mono text-xs font-bold uppercase tracking-wider text-text-secondary">
                    Environment Access (Optional)
                  </label>
                  <p className="text-[11px] text-text-muted font-sans">
                    Leave unselected to grant access to default non-production environments.
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {environments.map((env) => (
                      <label
                        key={env.id}
                        className={`flex items-center gap-2 p-2 border border-border-primary pixel-corners cursor-pointer text-xs font-mono transition-colors ${
                          selectedEnvIds.includes(env.id)
                            ? 'bg-brand-soft border-brand-primary/40 text-brand-dark'
                            : 'bg-bg-primary text-text-secondary hover:bg-bg-secondary'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedEnvIds.includes(env.id)}
                          onChange={() => handleToggleEnv(env.id)}
                          className="w-3.5 h-3.5"
                        />
                        <span>{env.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-border-primary">
                <button
                  type="button"
                  onClick={() => setIsInviteOpen(false)}
                  className="font-mono text-xs uppercase px-4 py-2 border-brutal bg-bg-secondary text-text-secondary hover:text-text-primary pixel-corners cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviteLoading}
                  className="font-mono text-xs font-bold uppercase bg-brand-primary text-white hover:bg-brand-bright px-5 py-2 border-brutal shadow-brutal pixel-corners cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {inviteLoading ? 'Creating...' : 'Generate Invite Link →'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Member Removal */}
      {memberToRemove && (
        <TypedConfirmationModal
          isOpen={true}
          title={`Remove Member: ${memberToRemove.user?.username || memberToRemove.user?.email}`}
          description={`Are you sure you want to remove this member from the project? They will immediately lose all access to secret environments and CI credentials.`}
          confirmText="REMOVE"
          actionLabel="Remove Member"
          onConfirm={handleConfirmRemoveMember}
          onCancel={() => setMemberToRemove(null)}
        />
      )}

      {/* SECTION 1: Current Members */}
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
        <div className="h-9 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-brand-primary rounded-full"></span>
            <span className="font-mono text-[11px] text-text-muted uppercase tracking-wider">
              members // active-roster ({members.length})
            </span>
          </div>
          {canManage && (
            <button
              onClick={() => {
                setIsInviteOpen(true);
                setInviteError('');
                setInviteSuccess('');
              }}
              className="font-mono text-[11px] font-bold uppercase bg-brand-primary text-white hover:bg-brand-bright px-3 py-1 border-brutal shadow-xs pixel-corners cursor-pointer flex items-center gap-1.5"
            >
              <span>+</span>
              <span>Invite Member</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-border-primary bg-bg-primary/50 text-text-muted text-[10px] uppercase tracking-wider">
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Joined</th>
                {canManage && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-primary/50">
              {members.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="py-8 text-center text-text-muted">
                    No members found in this vault.
                  </td>
                </tr>
              ) : (
                members.map((member) => {
                  const isSelf = member.userId === currentUser?.id;
                  const isOwner = member.role === 'OWNER';
                  const cannotDemoteOrRemove = isOwner && ownerCount <= 1;

                  return (
                    <tr key={member.id} className="hover:bg-bg-secondary/40 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-text-primary">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 border border-brand-primary bg-brand-soft flex items-center justify-center text-[10px] font-bold text-brand-dark pixel-corners shrink-0">
                            {(member.user?.username || member.user?.email || 'U').substring(0, 2).toUpperCase()}
                          </span>
                          <span>{member.user?.username || '—'}</span>
                          {isSelf && (
                            <span className="text-[10px] font-bold text-brand-dark bg-brand-soft px-1.5 py-0.2 border border-brand-primary/20">
                              YOU
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-text-secondary">{member.user?.email}</td>
                      <td className="py-3.5 px-4">
                        {canManage && !isSelf && !cannotDemoteOrRemove ? (
                          <select
                            value={member.role}
                            disabled={actionLoading === `role-${member.userId}`}
                            onChange={(e) => handleRoleChange(member, e.target.value as Member['role'])}
                            className="bg-bg-primary border border-border-primary px-2 py-1 text-xs font-mono text-text-primary pixel-corners focus:outline-none focus:border-brand-primary"
                          >
                            <option value="VIEWER">VIEWER</option>
                            <option value="DEVELOPER">DEVELOPER</option>
                            <option value="ADMIN">ADMIN</option>
                            {currentUserRole === 'OWNER' && <option value="OWNER">OWNER</option>}
                          </select>
                        ) : (
                          <span
                            className={`px-2 py-0.5 text-[11px] font-bold uppercase border pixel-corners ${
                              isOwner
                                ? 'bg-accent-yellow/20 text-accent-yellow border-accent-yellow/40'
                                : member.role === 'ADMIN'
                                ? 'bg-brand-soft text-brand-dark border-brand-primary/30'
                                : 'bg-bg-secondary text-text-secondary border-border-primary'
                            }`}
                          >
                            {member.role}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-text-muted">
                        {member.createdAt ? new Date(member.createdAt).toLocaleDateString() : '—'}
                      </td>
                      {canManage && (
                        <td className="py-3.5 px-4 text-right">
                          {!isSelf && !cannotDemoteOrRemove ? (
                            <button
                              onClick={() => setMemberToRemove(member)}
                              className="text-red-500 hover:text-red-600 font-mono text-xs uppercase px-2 py-1 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 pixel-corners transition-all cursor-pointer"
                              title="Remove member"
                            >
                              Remove
                            </button>
                          ) : (
                            <span className="text-text-muted text-[10px] uppercase font-mono">
                              {cannotDemoteOrRemove ? 'Last Owner' : 'Owner'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 2: Pending Invites */}
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
        <div className="h-9 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-accent-yellow rounded-full"></span>
            <span className="font-mono text-[11px] text-text-muted uppercase tracking-wider">
              invites // pending ({invites.length})
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-border-primary bg-bg-primary/50 text-text-muted text-[10px] uppercase tracking-wider">
                <th className="py-3 px-4">Invited Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Invited By</th>
                <th className="py-3 px-4">Expires</th>
                {canManage && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-primary/50">
              {invites.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="py-8 text-center text-text-muted font-sans text-xs">
                    No pending invitations. All team members have joined or invites have been resolved.
                  </td>
                </tr>
              ) : (
                invites.map((invite) => (
                  <tr key={invite.id} className="hover:bg-bg-secondary/40 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-text-primary">{invite.email}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 text-[11px] font-bold uppercase bg-brand-soft text-brand-dark border border-brand-primary/20 pixel-corners">
                        {invite.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-text-secondary">
                      {invite.invitedBy?.username || invite.invitedBy?.email || 'Admin'}
                    </td>
                    <td className="py-3.5 px-4 text-text-muted">
                      {new Date(invite.expiresAt).toLocaleDateString()}
                    </td>
                    {canManage && (
                      <td className="py-3.5 px-4 text-right space-x-2">
                        <button
                          onClick={() => handleGetInviteLink(invite.id, invite.email)}
                          disabled={actionLoading === `link-${invite.id}`}
                          className="text-text-primary hover:text-brand-primary font-mono text-xs uppercase px-2.5 py-1 bg-bg-secondary hover:bg-bg-primary border border-border-primary pixel-corners cursor-pointer transition-all disabled:opacity-50"
                        >
                          {actionLoading === `link-${invite.id}` ? 'Generating...' : 'Get Link'}
                        </button>
                        <button
                          onClick={() => handleRevokeInvite(invite.id)}
                          disabled={actionLoading === `revoke-${invite.id}`}
                          className="text-red-500 hover:text-red-600 font-mono text-xs uppercase px-2.5 py-1 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 pixel-corners cursor-pointer transition-all disabled:opacity-50"
                        >
                          {actionLoading === `revoke-${invite.id}` ? 'Revoking...' : 'Revoke'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
