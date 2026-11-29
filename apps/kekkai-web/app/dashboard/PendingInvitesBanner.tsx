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
    <div className="rounded-lg border border-[var(--d-accent-border)] bg-[var(--d-surface)] p-4 md:p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--d-accent)]" />
          <h3 className="text-xs font-medium text-[var(--d-accent)]">
            Pending invitations ({invites.length})
          </h3>
        </div>
      </div>

      {error && (
        <div className="p-2.5 bg-red-500/10 border border-red-500/30 text-red-400 font-mono text-xs rounded">
          {error}
        </div>
      )}

      <div className="divide-y divide-[var(--d-border)]">
        {invites.map((inv) => {
          const isLoading = loadingId === inv.id;
          return (
            <div
              key={inv.id}
              className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-[var(--d-text)]">
                    {inv.project.name}
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-mono uppercase bg-[var(--d-accent-soft)] text-[var(--d-accent)] border border-[var(--d-accent-border)] rounded">
                    {inv.role}
                  </span>
                </div>
                <p className="text-xs text-[var(--d-muted)] mt-0.5">
                  Invited by{' '}
                  <span className="font-mono text-[var(--d-text)]">
                    {inv.invitedBy?.username || inv.invitedBy?.email || 'Project Administrator'}
                  </span>
                  {' · '}
                  <span>Expires {new Date(inv.expiresAt).toLocaleDateString()}</span>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleAccept(inv.id)}
                  className="text-xs font-medium bg-[var(--d-accent)] text-[var(--d-accent-fg)] hover:opacity-90 px-3.5 py-1.5 rounded-md cursor-pointer transition-opacity disabled:opacity-50"
                >
                  {isLoading ? 'Accepting...' : 'Accept'}
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleDecline(inv.id)}
                  className="text-xs bg-[var(--d-elevated)] hover:bg-[var(--d-bg)] text-[var(--d-muted)] hover:text-[var(--d-text)] px-3 py-1.5 rounded-md border border-[var(--d-border)] cursor-pointer transition-colors disabled:opacity-50"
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
