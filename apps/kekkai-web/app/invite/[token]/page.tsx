import React from 'react';
import Link from 'next/link';
import { getInvitePreview, getCurrentUser } from '@/app/actions';
import { InviteClient } from './InviteClient';
import { ThemeToggle } from '@/components/ThemeToggle';

export default async function InviteAcceptPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const [previewRes, user] = await Promise.all([
    getInvitePreview(token),
    getCurrentUser().catch(() => null),
  ]);

  if (previewRes.error || !previewRes.invite) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary font-sans flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute top-6 right-6 z-20 flex items-center gap-3">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-md relative z-10">
          <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners p-8 text-center space-y-5">
            <div className="w-12 h-12 bg-red-500/10 border border-red-500/30 text-red-500 flex items-center justify-center mx-auto pixel-corners text-xl font-bold font-mono">
              ✕
            </div>
            <h1 className="text-2xl font-display font-extrabold uppercase text-text-primary tracking-tight">
              Invitation Not Found
            </h1>
            <p className="text-text-secondary text-sm font-sans max-w-sm mx-auto">
              This invitation link is invalid, has expired, or was already accepted.
            </p>
            <div className="pt-3">
              <Link
                href="/dashboard"
                className="font-mono text-xs font-bold uppercase bg-text-primary text-bg-primary hover:bg-brand-primary hover:text-white px-5 py-2.5 border-brutal shadow-brutal inline-block pixel-corners transition-all"
              >
                Go to Dashboard
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary font-sans flex flex-col items-center justify-center p-6 relative overflow-hidden selection:bg-brand-soft selection:text-brand-dark">
      {/* Top Controls */}
      <div className="absolute top-6 right-6 z-20 flex items-center gap-3">
        <ThemeToggle />
      </div>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-6 relative overflow-hidden w-full">
        {/* Pixel Art / Geometric Accents */}
        <div className="absolute top-1/4 -right-12 w-48 h-48 bg-brand-soft/40 -z-10 pixel-corners border border-brand-primary/20 pointer-events-none hidden sm:block" />
        <div className="absolute bottom-1/4 -left-12 w-48 h-48 bg-accent-yellow/20 -z-10 pixel-corners border border-accent-yellow/40 pointer-events-none hidden sm:block" />

        <div className="w-full max-w-lg relative z-10">
          <InviteClient
            token={token}
            invite={previewRes.invite}
            user={user}
          />
        </div>
      </main>
    </div>
  );
}
