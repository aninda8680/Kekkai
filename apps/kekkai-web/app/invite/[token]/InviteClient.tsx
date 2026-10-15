'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { acceptInvite, declineInvite, logout } from '@/app/actions';

interface InvitePreview {
  id: string;
  projectId: string;
  projectName: string;
  projectSlug: string;
  inviterName: string;
  role: string;
  maskedEmail: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED' | 'DECLINED';
  expiresAt: string;
}

interface CurrentUser {
  id: string;
  email: string;
  username?: string;
}

export function InviteClient({
  token,
  invite,
  user,
}: {
  token: string;
  invite: InvitePreview;
  user: CurrentUser | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declined, setDeclined] = useState(invite.status === 'DECLINED');
  const [acceptedProject, setAcceptedProject] = useState<{ id: string; name: string } | null>(
    invite.status === 'ACCEPTED' ? { id: invite.projectId, name: invite.projectName } : null
  );

  const returnUrl = `/invite/${token}`;

  const handleAccept = async () => {
    setError(null);
    setLoading(true);

    const res = await acceptInvite(token);
    setLoading(false);

    if (res.unauthenticated) {
      router.push(`/login?returnTo=${encodeURIComponent(returnUrl)}`);
      return;
    }

    if (res.error) {
      setError(res.error);
      return;
    }

    if (res.project) {
      setAcceptedProject(res.project);
      setTimeout(() => {
        router.push(`/dashboard/projects/${res.project.id}`);
      }, 1500);
    }
  };

  const handleDecline = async () => {
    if (!confirm('Are you sure you want to decline this invitation?')) return;
    setError(null);
    setLoading(true);

    const res = await declineInvite(token);
    setLoading(false);

    if (res.error) {
      setError(res.error);
    } else {
      setDeclined(true);
    }
  };

  const handleSwitchAccount = async () => {
    setLoading(true);
    await logout();
  };

  // If already accepted
  if (acceptedProject) {
    return (
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners p-8 text-center space-y-4">
        <div className="w-12 h-12 bg-brand-soft border border-brand-primary/30 text-brand-dark flex items-center justify-center mx-auto pixel-corners text-2xl font-bold font-mono">
          ✓
        </div>
        <h2 className="text-2xl font-display font-extrabold uppercase text-text-primary tracking-tight">
          Invitation Accepted
        </h2>
        <p className="text-text-secondary text-sm font-sans max-w-sm mx-auto">
          You are now a member of <strong className="text-text-primary font-mono">{acceptedProject.name}</strong>. Redirecting to your vault...
        </p>
        <div className="pt-3">
          <Link
            href={`/dashboard/projects/${acceptedProject.id}`}
            className="font-mono text-xs font-bold uppercase bg-brand-primary text-white hover:bg-brand-bright px-6 py-3 border-brutal shadow-brutal inline-block pixel-corners transition-all"
          >
            Open Project Vault →
          </Link>
        </div>
      </div>
    );
  }

  // If declined
  if (declined) {
    return (
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners p-8 text-center space-y-4">
        <div className="w-12 h-12 bg-red-500/10 border border-red-500/30 text-red-500 flex items-center justify-center mx-auto pixel-corners text-xl font-bold font-mono">
          ✕
        </div>
        <h2 className="text-2xl font-display font-extrabold uppercase text-text-primary tracking-tight">
          Invitation Declined
        </h2>
        <p className="text-text-secondary text-sm font-sans max-w-sm mx-auto">
          You have declined the invitation to join <strong className="text-text-primary font-mono">{invite.projectName}</strong>.
        </p>
        <div className="pt-3">
          <Link
            href="/dashboard"
            className="font-mono text-xs font-bold uppercase bg-bg-secondary text-text-primary hover:bg-bg-primary px-5 py-2.5 border-brutal shadow-brutal inline-block pixel-corners transition-all"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  // If expired or revoked
  if (invite.status === 'EXPIRED') {
    return (
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners p-8 text-center space-y-4">
        <div className="w-12 h-12 bg-accent-yellow/20 border border-accent-yellow/50 text-accent-yellow flex items-center justify-center mx-auto pixel-corners text-xl font-bold font-mono">
          !
        </div>
        <h2 className="text-2xl font-display font-extrabold uppercase text-text-primary tracking-tight">
          Invitation Expired
        </h2>
        <p className="text-text-secondary text-sm font-sans max-w-sm mx-auto">
          This invitation to join <strong className="text-text-primary font-mono">{invite.projectName}</strong> expired on {new Date(invite.expiresAt).toLocaleDateString()}. Please request a new invite from an administrator.
        </p>
        <div className="pt-3">
          <Link
            href="/dashboard"
            className="font-mono text-xs font-bold uppercase bg-bg-secondary text-text-primary hover:bg-bg-primary px-5 py-2.5 border-brutal shadow-brutal inline-block pixel-corners transition-all"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (invite.status === 'REVOKED') {
    return (
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners p-8 text-center space-y-4">
        <div className="w-12 h-12 bg-red-500/10 border border-red-500/30 text-red-500 flex items-center justify-center mx-auto pixel-corners text-xl font-bold font-mono">
          ✕
        </div>
        <h2 className="text-2xl font-display font-extrabold uppercase text-text-primary tracking-tight">
          Invitation Revoked
        </h2>
        <p className="text-text-secondary text-sm font-sans max-w-sm mx-auto">
          This invitation has been revoked by a project administrator.
        </p>
        <div className="pt-3">
          <Link
            href="/dashboard"
            className="font-mono text-xs font-bold uppercase bg-bg-secondary text-text-primary hover:bg-bg-primary px-5 py-2.5 border-brutal shadow-brutal inline-block pixel-corners transition-all"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
      {/* Title Bar */}
      <div className="h-9 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
        </div>
        <span className="font-mono text-[11px] text-text-muted uppercase tracking-wider">
          team // accept-invite
        </span>
      </div>

      <div className="p-8 md:p-10 space-y-6">
        <div>
          <div className="font-mono text-xs font-bold text-brand-dark bg-brand-soft uppercase tracking-widest mb-3 border border-brand-primary/20 px-2.5 py-1 inline-flex items-center gap-2">
            <span className="w-1.5 h-1.5 bg-brand-primary" />
            TEAM INVITATION
          </div>
          <h1 className="text-3xl font-display font-extrabold uppercase tracking-tight text-text-primary mb-2">
            Join {invite.projectName}
          </h1>
          <p className="text-text-secondary text-sm leading-relaxed">
            <strong className="text-text-primary font-mono">{invite.inviterName}</strong> has invited you to collaborate on the <strong className="text-text-primary font-mono">{invite.projectName}</strong> secret vault.
          </p>
        </div>

        {/* Invite Details Card */}
        <div className="bg-bg-primary border border-border-primary p-4 space-y-3 font-mono text-xs pixel-corners">
          <div className="flex justify-between items-center py-1 border-b border-border-primary/50">
            <span className="text-text-muted uppercase">Project Vault:</span>
            <span className="font-bold text-text-primary">{invite.projectName}</span>
          </div>
          <div className="flex justify-between items-center py-1 border-b border-border-primary/50">
            <span className="text-text-muted uppercase">Invited By:</span>
            <span className="text-text-primary">{invite.inviterName}</span>
          </div>
          <div className="flex justify-between items-center py-1 border-b border-border-primary/50">
            <span className="text-text-muted uppercase">Role Granted:</span>
            <span className="font-bold text-brand-primary uppercase px-2 py-0.5 bg-brand-soft border border-brand-primary/20">
              {invite.role}
            </span>
          </div>
          <div className="flex justify-between items-center py-1 border-b border-border-primary/50">
            <span className="text-text-muted uppercase">Sent To:</span>
            <span className="text-text-primary font-mono">{invite.maskedEmail}</span>
          </div>
          <div className="flex justify-between items-center py-1">
            <span className="text-text-muted uppercase">Expires:</span>
            <span className="text-text-secondary">{new Date(invite.expiresAt).toLocaleDateString()}</span>
          </div>
        </div>

        {/* Error notification (e.g. Email Mismatch) */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-mono p-4 border-l-4 border-l-red-500 space-y-2 pixel-corners">
            <div className="flex items-center gap-2 font-bold">
              <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span>{error}</span>
            </div>
            {user && (
              <p className="text-[11px] text-text-secondary">
                You are currently signed in as <strong className="text-text-primary font-mono">{user.email}</strong>.
              </p>
            )}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleSwitchAccount}
                className="font-mono text-xs font-bold uppercase underline hover:text-red-500 cursor-pointer"
              >
                Switch Account →
              </button>
            </div>
          </div>
        )}

        {/* Current Auth Status / Action Buttons */}
        {user ? (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between text-xs font-mono text-text-muted border-t border-border-primary pt-3">
              <span>Signed in as: <strong className="text-text-primary">{user.email}</strong></span>
              <button
                type="button"
                onClick={handleSwitchAccount}
                className="text-brand-primary hover:underline cursor-pointer"
              >
                Switch
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={handleAccept}
                disabled={loading}
                className="flex-1 bg-text-primary text-bg-primary hover:bg-brand-primary hover:text-white font-mono text-sm font-bold uppercase py-3.5 px-6 border-brutal shadow-brutal active:translate-y-0.5 active:shadow-none transition-all pixel-corners disabled:opacity-75 cursor-pointer flex items-center justify-center gap-2 min-h-[48px]"
              >
                {loading ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-current shrink-0" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>Accepting...</span>
                  </>
                ) : (
                  "Accept Invitation →"
                )}
              </button>

              <button
                type="button"
                onClick={handleDecline}
                disabled={loading}
                className="font-mono text-xs font-bold uppercase py-3.5 px-6 border-brutal bg-bg-surface hover:bg-red-500/10 hover:text-red-600 text-text-secondary shadow-brutal active:translate-y-0.5 active:shadow-none transition-all pixel-corners disabled:opacity-60 cursor-pointer"
              >
                Decline
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-4 border-t border-border-primary">
            <div className="p-4 bg-brand-soft border border-brand-primary/20 text-brand-dark text-xs font-mono pixel-corners">
              <p>
                To accept this invitation, please log in or sign up with the invited email address (<strong>{invite.maskedEmail}</strong>).
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Link
                href={`/login?returnTo=${encodeURIComponent(returnUrl)}`}
                className="flex-1 text-center bg-text-primary text-bg-primary hover:bg-brand-primary hover:text-white font-mono text-sm font-bold uppercase py-3.5 px-6 border-brutal shadow-brutal active:translate-y-0.5 active:shadow-none transition-all pixel-corners flex items-center justify-center"
              >
                Log In to Accept →
              </Link>
              <Link
                href={`/register?returnTo=${encodeURIComponent(returnUrl)}`}
                className="flex-1 text-center font-mono text-sm font-bold uppercase py-3.5 px-6 border-brutal bg-bg-surface hover:bg-bg-secondary text-text-primary shadow-brutal active:translate-y-0.5 active:shadow-none transition-all pixel-corners flex items-center justify-center"
              >
                Create Account
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
