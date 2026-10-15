'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { acceptMyInvite, declineMyInvite } from '@/app/actions';

interface PendingInvite {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  createdAt: string;
  project: {
    id: string;
    name: string;
    slug: string;
  };
  invitedBy?: {
    id: string;
    email: string;
    username?: string;
  };
}

export function PendingInvitesBanner({ initialInvites }: { initialInvites: PendingInvite[] }) {
  const router = useRouter();
  const [invites, setInvites] = useState<PendingInvite[]>(initialInvites);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (invites.length === 0) return null;

  const handleAccept = async (inviteId: string) => {
    setLoadingId(inviteId);
    setError(null);
    const res = await acceptMyInvite(inviteId);
    setLoadingId(null);

    if (res.error) {
      setError(res.error);
    } else {
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      router.refresh();
    }
  };

  const handleDecline = async (inviteId: string) => {
    if (!confirm('Are you sure you want to decline this invitation?')) return;
    setLoadingId(inviteId);
    setError(null);
    const res = await declineMyInvite(inviteId);
    setLoadingId(null);

    if (res.error) {
      setError(res.error);
    } else {
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      router.refresh();
    }
  };

  return (
    <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners p-4 md:p-5 border-l-4 border-l-brand-primary space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-brand-primary animate-pulse" />
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-brand-dark">
            Incoming Team Invitations ({invites.length})
          </h3>
        </div>
        <span className="font-mono text-[10px] text-text-muted uppercase">Website Notification</span>
      </div>

      {error && (
        <div className="p-2.5 bg-red-500/10 border border-red-500/30 text-red-500 font-mono text-xs pixel-corners">
          {error}
        </div>
      )}

      <div className="divide-y divide-border-primary/60">
        {invites.map((inv) => {
          const isLoading = loadingId === inv.id;
          return (
            <div
              key={inv.id}
              className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-extrabold text-sm md:text-base text-text-primary uppercase tracking-tight">
                    {inv.project.name}
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-brand-soft text-brand-dark border border-brand-primary/20 pixel-corners">
                    {inv.role}
                  </span>
                </div>
                <p className="text-xs text-text-secondary mt-0.5 font-sans">
                  Invited by{' '}
                  <span className="font-mono font-bold text-text-primary">
                    {inv.invitedBy?.username || inv.invitedBy?.email || 'Project Administrator'}
                  </span>
                  {' · '}
                  <span className="text-text-muted">Expires {new Date(inv.expiresAt).toLocaleDateString()}</span>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleAccept(inv.id)}
                  className="font-mono text-xs font-bold uppercase bg-brand-primary hover:bg-brand-bright text-white px-3.5 py-1.5 border-brutal shadow-xs active:translate-y-0.5 pixel-corners cursor-pointer transition-all disabled:opacity-50"
                >
                  {isLoading ? 'Accepting...' : 'Accept Invitation →'}
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleDecline(inv.id)}
                  className="font-mono text-xs uppercase bg-bg-secondary hover:bg-bg-primary text-text-secondary hover:text-text-primary px-3 py-1.5 border border-border-primary pixel-corners cursor-pointer transition-all disabled:opacity-50"
                >
                  Decline
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
