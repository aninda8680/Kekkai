import React from 'react';
import { getSessions, getCurrentUser } from '@/app/actions';
import { ProfileSettingsClient } from './ProfileSettingsClient';
import { ThemeToggle } from '@/components/ThemeToggle';

export default async function SettingsPage() {
  const [sessionsData, userData] = await Promise.all([
    getSessions().catch(() => null),
    getCurrentUser().catch(() => null),
  ]);

  return (
    <div className="max-w-5xl mx-auto space-y-5 md:space-y-6">
      <div className="pb-3 md:pb-4 border-b border-border-primary flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="font-mono text-[10px] font-bold text-brand-dark bg-brand-soft px-2 py-0.5 border border-brand-primary/20 uppercase pixel-corners">
              ACCOUNT // SETTINGS & PROFILE
            </span>
          </div>
          <h1 className="text-xl md:text-2xl lg:text-3xl font-display font-extrabold uppercase tracking-tight text-text-primary">
            User Profile & Settings
          </h1>
          <p className="text-text-secondary text-xs sm:text-sm font-sans mt-0.5">
            Manage your account profile, username, security credentials, active sessions, authorized CLI devices, and appearance theme.
          </p>
        </div>
        <div className="shrink-0 pt-1">
          <ThemeToggle />
        </div>
      </div>

      <ProfileSettingsClient
        initialUser={userData}
        initialWebSessions={sessionsData?.webSessions || []}
        initialCliDevices={sessionsData?.cliDevices || []}
      />
    </div>
  );
}
