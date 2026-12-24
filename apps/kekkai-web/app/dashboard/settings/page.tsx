import React from 'react';
import { getSessions, getCurrentUser } from '@/app/actions';
import { ProfileSettingsClient } from './ProfileSettingsClient';
import { ThemeToggle } from '@/components/ThemeToggle';

async function getSettingsData() {
  const [sessionsData, userData] = await Promise.all([
    getSessions().catch(() => null),
    getCurrentUser().catch(() => null),
  ]);
  return { sessionsData, userData, referenceTime: Date.now() };
}

export default async function SettingsPage() {
  const { sessionsData, userData, referenceTime } = await getSettingsData();

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="pb-4 border-b border-[var(--d-border)] flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[var(--d-text)]">
            Settings
          </h1>
          <p className="text-[var(--d-muted)] text-xs mt-1">
            Manage your profile, security credentials, active sessions, authorized CLI devices, and theme.
          </p>
        </div>
        <div className="shrink-0 pt-0.5">
          <ThemeToggle />
        </div>
      </div>

      <ProfileSettingsClient
        initialUser={userData}
        initialWebSessions={sessionsData?.webSessions || []}
        initialCliDevices={sessionsData?.cliDevices || []}
        referenceTime={referenceTime}
      />
    </div>
  );
}
