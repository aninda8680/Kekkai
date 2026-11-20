'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { updateProfile, changePassword, revokeWebSession, revokeCliDevice } from '@/app/actions';
import { TypedConfirmationModal } from '@/components/TypedConfirmationModal';
import { ThemeToggle, setAppTheme, getAppTheme } from '@/components/ThemeToggle';
import { copyToClipboard as copyUtil } from '@/components/copy-utils';

interface UserData {
  id: string;
  email: string;
  username?: string | null;
  usernameChangedAt?: string | null;
  emailVerified: boolean;
  totpEnabled: boolean;
  createdAt: string;
}

interface WebSessionData {
  id: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: string;
}

interface CliDeviceData {
  id: string;
  name: string;
  lastIp?: string | null;
  lastUsedAt: string;
}

export function ProfileSettingsClient({
  initialUser,
  initialWebSessions,
  initialCliDevices,
}: {
  initialUser: UserData | null;
  initialWebSessions: WebSessionData[];
  initialCliDevices: CliDeviceData[];
}) {
  const router = useRouter();

  // Active tab state
  const [activeTab, setActiveTab] = useState<'profile' | 'appearance' | 'devices' | 'security'>('profile');
  const [currentAppTheme, setCurrentAppTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    setCurrentAppTheme(getAppTheme());
    const syncTheme = (e?: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail === 'dark' || detail === 'light') {
        setCurrentAppTheme(detail);
      } else {
        setCurrentAppTheme(getAppTheme());
      }
    };
    window.addEventListener('cloak-theme-change', syncTheme);
    window.addEventListener('storage', syncTheme);
    return () => {
      window.removeEventListener('cloak-theme-change', syncTheme);
      window.removeEventListener('storage', syncTheme);
    };
  }, []);

  // User state
  const [user, setUser] = useState<UserData | null>(initialUser);
  const [newUsername, setNewUsername] = useState(initialUser?.username || '');
  const [usernameLoading, setUsernameLoading] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameSuccess, setUsernameSuccess] = useState<string | null>(null);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // Sessions and devices state
  const [webSessions, setWebSessions] = useState(initialWebSessions);
  const [cliDevices, setCliDevices] = useState(initialCliDevices);
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; type: 'web' | 'cli'; name: string } | null>(null);

  // Clipboard copy state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyToClipboard = async (text: string, key: string) => {
    const success = await copyUtil(text);
    if (success) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  // 30-day username change limit calculation
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
  const lastChangedDate = user?.usernameChangedAt ? new Date(user.usernameChangedAt) : null;
  const timeSinceChange = lastChangedDate ? Date.now() - lastChangedDate.getTime() : null;
  const isCooldownActive = timeSinceChange !== null && timeSinceChange < THIRTY_DAYS_MS;
  const remainingCooldownDays = isCooldownActive && timeSinceChange !== null
    ? Math.ceil((THIRTY_DAYS_MS - timeSinceChange) / (24 * 60 * 60 * 1000))
    : 0;
  const nextChangeEligibleDate = isCooldownActive && lastChangedDate
    ? new Date(lastChangedDate.getTime() + THIRTY_DAYS_MS)
    : null;

  // Handle Username update
  const handleUpdateUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsernameError(null);
    setUsernameSuccess(null);

    if (isCooldownActive) {
      setUsernameError(`Username can only be changed once every 30 days. You can change it again in ${remainingCooldownDays} day${remainingCooldownDays === 1 ? '' : 's'}.`);
      return;
    }

    const trimmed = newUsername.trim();
    if (!trimmed) {
      setUsernameError('Username cannot be empty');
      return;
    }

    if (trimmed === user?.username) {
      setUsernameError('This is already your current username');
      return;
    }

    if (trimmed.length < 2 || trimmed.length > 30) {
      setUsernameError('Username must be between 2 and 30 characters');
      return;
    }

    if (!/^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
      setUsernameError('Username can only contain letters, numbers, hyphens, and underscores');
      return;
    }

    setUsernameLoading(true);
    try {
      const res = await updateProfile(trimmed);
      if (res?.error) {
        setUsernameError(res.error);
      } else {
        setUsernameSuccess(`Username updated to @${trimmed}`);
        if (res.user) {
          setUser(res.user);
        } else if (user) {
          setUser({ ...user, username: trimmed });
        }
        router.refresh();
      }
    } catch {
      setUsernameError('Failed to communicate with authentication server');
    } finally {
      setUsernameLoading(false);
    }
  };

  // Handle Password change
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword) {
      setPasswordError('Current password is required');
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match');
      return;
    }

    setPasswordLoading(true);
    try {
      const res = await changePassword(currentPassword, newPassword);
      if (res?.error) {
        setPasswordError(res.error);
      } else {
        setPasswordSuccess('Password changed successfully');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch {
      setPasswordError('Failed to change password');
    } finally {
      setPasswordLoading(false);
    }
  };

  // Handle Session/Device Revocation
  const handleRevoke = async () => {
    if (!revokeTarget) return;

    if (revokeTarget.type === 'web') {
      await revokeWebSession(revokeTarget.id);
      setWebSessions(webSessions.filter((s) => s.id !== revokeTarget.id));
    } else {
      await revokeCliDevice(revokeTarget.id);
      setCliDevices(cliDevices.filter((d) => d.id !== revokeTarget.id));
    }

    setRevokeTarget(null);
    router.refresh();
  };

  const displayName = user?.username || user?.email?.split('@')[0] || 'User';
  const userInitials = (user?.username || user?.email || 'U').substring(0, 2).toUpperCase();

  return (
    <div className="space-y-4 sm:space-y-5">
      <TypedConfirmationModal
        isOpen={!!revokeTarget}
        title={`Revoke ${revokeTarget?.type === 'web' ? 'Web Session' : 'CLI Device'}`}
        description={`This will permanently revoke access for "${revokeTarget?.name}". The session/device will immediately lose access to CLOAK-ENV.`}
        confirmText="revoke"
        actionLabel="Revoke Access"
        onConfirm={handleRevoke}
        onCancel={() => setRevokeTarget(null)}
      />

      {/* ── Top Hero: Profile Identity Card ── */}
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
        {/* 3-dot window bar */}
        <div className="h-6 bg-bg-secondary border-b border-border-primary flex items-center px-3 gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full bg-border-primary"></div>
          <div className="w-1.5 h-1.5 rounded-full bg-border-primary"></div>
          <div className="w-1.5 h-1.5 rounded-full bg-border-primary"></div>
          <span className="text-[10px] font-mono text-text-muted ml-1">identity // profile-overview</span>
        </div>

        <div className="px-3.5 py-2 sm:px-4 sm:py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* Retro Pixel Avatar */}
            <div className="relative shrink-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 border-brutal bg-brand-soft border-brand-primary flex items-center justify-center font-mono font-extrabold text-xs sm:text-sm text-brand-dark pixel-corners shadow-sm">
                {userInitials}
              </div>
              <div
                className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-brand-primary border border-bg-surface pixel-corners flex items-center justify-center"
                title="Active Account"
              >
                <div className="w-1 h-1 bg-white rounded-full animate-pulse" />
              </div>
            </div>

            {/* Profile Meta */}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h1 className="text-xs sm:text-sm font-display font-extrabold text-text-primary tracking-tight">
                  @{user?.username || 'anonymous'}
                </h1>
                {user?.emailVerified && (
                  <span className="font-mono text-[9px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-500/10 px-1.5 py-0.2 border border-emerald-500/30 uppercase pixel-corners">
                    VERIFIED
                  </span>
                )}
                <span className="hidden sm:inline text-text-muted text-[11px]">•</span>
                <span className="text-[11px] sm:text-xs font-mono text-text-secondary truncate">
                  {user?.email || 'No email attached'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] sm:text-[11px] font-mono text-text-muted mt-0.5">
                <span>UID: <code className="text-text-primary bg-bg-secondary px-1 border border-border-primary text-[10px]">{user?.id?.slice(0, 8) || 'unknown'}...</code></span>
                {user?.createdAt && (
                  <>
                    <span className="text-text-muted">•</span>
                    <span>Joined {new Date(user.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Quick Actions / Copy UID */}
          <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
            <button
              onClick={() => copyToClipboard(user?.id || '', 'uid')}
              className="h-7 px-2.5 text-[11px] font-mono uppercase bg-bg-secondary hover:bg-bg-elevated border border-border-primary transition-colors text-text-primary flex items-center gap-1.5 pixel-corners cursor-pointer"
              title="Copy User ID"
            >
              <svg className="w-3 h-3 text-text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              <span>{copiedKey === 'uid' ? 'Copied!' : 'Copy UID'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Navigation Tabs ── */}
      <div className="border-b border-border-primary flex items-center gap-1 sm:gap-2 overflow-x-auto pb-px">
        <button
          onClick={() => setActiveTab('profile')}
          className={`px-3.5 py-2 text-xs font-mono font-bold uppercase transition-all border-b-2 cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'profile'
              ? 'border-brand-primary text-brand-dark dark:text-brand-bright bg-brand-soft/30'
              : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-bg-secondary/50'
          }`}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          Identity & Username
        </button>

        <button
          onClick={() => setActiveTab('appearance')}
          className={`px-3.5 py-2 text-xs font-mono font-bold uppercase transition-all border-b-2 cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'appearance'
              ? 'border-brand-primary text-brand-dark dark:text-brand-bright bg-brand-soft/30'
              : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-bg-secondary/50'
          }`}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
          Appearance & Theme
        </button>

        <button
          onClick={() => setActiveTab('devices')}
          className={`px-3.5 py-2 text-xs font-mono font-bold uppercase transition-all border-b-2 cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'devices'
              ? 'border-brand-primary text-brand-dark dark:text-brand-bright bg-brand-soft/30'
              : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-bg-secondary/50'
          }`}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          Devices & Sessions ({cliDevices.length + webSessions.length})
        </button>

        <button
          onClick={() => setActiveTab('security')}
          className={`px-3.5 py-2 text-xs font-mono font-bold uppercase transition-all border-b-2 cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'security'
              ? 'border-brand-primary text-brand-dark dark:text-brand-bright bg-brand-soft/30'
              : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-bg-secondary/50'
          }`}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          Password & Security
        </button>
      </div>

      {/* ── TAB 1: Profile & Identity ── */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main: Change Username Form */}
          <div className="lg:col-span-2 space-y-6">
            <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
              <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center px-4 gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <span className="text-[11px] font-mono text-text-muted ml-2">settings // change-username</span>
              </div>

              <div className="p-5 sm:p-6">
                <h3 className="text-base sm:text-lg font-display font-extrabold uppercase tracking-tight text-text-primary mb-1">
                  Change Username
                </h3>
                <p className="text-text-secondary text-xs font-sans mb-5 leading-relaxed">
                  Your username is your unique identifier across the CLOAK-ENV vault, CLI commands, and project audit logs.
                </p>

                {isCooldownActive && (
                  <div className="mb-5 p-3.5 pixel-corners bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 font-mono text-xs space-y-1">
                    <div className="flex items-center gap-2 font-bold uppercase">
                      <svg className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      <span>30-Day Change Cooldown Active</span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      Usernames can only be changed once every 30 days. You can update your username again in <strong>{remainingCooldownDays} day{remainingCooldownDays === 1 ? '' : 's'}</strong> ({nextChangeEligibleDate?.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}).
                    </p>
                  </div>
                )}

                {usernameSuccess && (
                  <div className="mb-5 p-3 pixel-corners bg-brand-soft border border-brand-primary/30 text-brand-dark font-mono text-xs flex items-center gap-2">
                    <svg className="w-4 h-4 shrink-0 text-brand-primary" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    <span>{usernameSuccess}</span>
                  </div>
                )}

                {usernameError && (
                  <div className="mb-5 p-3 pixel-corners bg-red-500/10 border border-red-500/30 text-accent-red font-mono text-xs flex items-center gap-2">
                    <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                    </svg>
                    <span>{usernameError}</span>
                  </div>
                )}

                <form onSubmit={handleUpdateUsername} className="space-y-4">
                  <div>
                    <label className="block text-xs font-mono font-bold uppercase text-text-secondary mb-1.5">
                      Current Username
                    </label>
                    <div className="w-full bg-bg-secondary border border-border-primary px-3 py-2 text-text-muted font-mono text-xs pixel-corners flex items-center justify-between">
                      <span>@{user?.username || 'none'}</span>
                      <span className="text-[10px] text-brand-dark bg-brand-soft px-1.5 py-0.5 border border-brand-primary/20">active</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-mono font-bold uppercase text-text-primary">
                        New Username
                      </label>
                      <span className="font-mono text-[10px] text-text-muted uppercase">
                        Change Limit: 1x / 30 Days
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 font-mono text-xs text-text-muted">@</span>
                      <input
                        type="text"
                        value={newUsername}
                        disabled={isCooldownActive || usernameLoading}
                        onChange={(e) => {
                          setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''));
                          setUsernameError(null);
                        }}
                        className="w-full bg-bg-primary border border-border-primary pl-7 pr-3 py-2 text-text-primary font-mono text-xs focus:outline-none focus:border-brand-primary disabled:opacity-50 disabled:cursor-not-allowed pixel-corners"
                        placeholder="new_username"
                        required
                        minLength={2}
                        maxLength={30}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] font-mono text-text-muted leading-relaxed">
                      Allowed: letters, numbers, hyphens, and underscores (2-30 characters). Username can only be updated once every 30 days.
                    </p>
                  </div>

                  <div className="pt-2 flex items-center justify-between">
                    <span className="text-[11px] font-mono text-text-secondary">
                      Preview: <strong className="text-brand-dark dark:text-brand-bright">@{newUsername || displayName}</strong>
                    </span>
                    <button
                      type="submit"
                      disabled={isCooldownActive || usernameLoading || newUsername === user?.username || !newUsername.trim()}
                      className="px-4 py-2 text-xs font-mono font-bold uppercase bg-brand-primary hover:bg-brand-bright text-white border-brutal shadow-brutal disabled:opacity-40 disabled:cursor-not-allowed transition-all pixel-corners cursor-pointer"
                    >
                      {isCooldownActive ? '30-Day Cooldown' : usernameLoading ? 'Saving...' : 'Save Username'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>

          {/* Side: Account Overview Details */}
          <div className="space-y-6">
            <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
              <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center px-4 gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <span className="text-[11px] font-mono text-text-muted ml-2">account // status</span>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <span className="block font-mono text-[10px] text-text-muted uppercase">Email Address</span>
                  <p className="font-mono text-xs text-text-primary mt-0.5 truncate">{user?.email}</p>
                </div>
                <div>
                  <span className="block font-mono text-[10px] text-text-muted uppercase">Account ID</span>
                  <p className="font-mono text-xs text-text-primary mt-0.5 break-all">{user?.id}</p>
                </div>
                <div>
                  <span className="block font-mono text-[10px] text-text-muted uppercase">Security Type</span>
                  <p className="font-mono text-xs text-brand-dark dark:text-brand-bright mt-0.5">Argon2id + AES-256-GCM Envelope</p>
                </div>
                <div>
                  <span className="block font-mono text-[10px] text-text-muted uppercase">CLI Authentication</span>
                  <p className="font-mono text-xs text-text-primary mt-0.5">OAuth 2.0 Device Flow (RFC 8628)</p>
                </div>
                <div>
                  <span className="block font-mono text-[10px] text-text-muted uppercase">Username Last Changed</span>
                  <p className="font-mono text-xs text-text-secondary mt-0.5">
                    {user?.usernameChangedAt
                      ? new Date(user.usernameChangedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
                      : 'Never (Eligible)'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB: Appearance & Theme ── */}
      {activeTab === 'appearance' && (
        <div className="space-y-6">
          <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
            <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <span className="text-[11px] font-mono text-text-muted ml-2">settings // appearance-theme</span>
              </div>
              <span className="font-mono text-[10px] text-brand-dark bg-brand-soft border border-brand-primary/20 px-2 py-0.5 pixel-corners uppercase font-bold">
                PREFERENCE SAVED
              </span>
            </div>

            <div className="p-6 md:p-8 space-y-6">
              <div>
                <h3 className="text-lg font-display font-extrabold uppercase tracking-tight text-text-primary mb-1">
                  Website Theme & Color Scheme
                </h3>
                <p className="text-text-secondary text-xs sm:text-sm font-sans leading-relaxed max-w-2xl">
                  Choose between Light mode and Dark mode. Your preference is automatically saved and synced across all pages. The signature green branding is preserved in both themes.
                </p>
              </div>

              {/* Theme Selection Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                {/* Light Theme Card */}
                <div
                  onClick={() => setAppTheme('light')}
                  className={`border-brutal p-5 pixel-corners cursor-pointer transition-all relative ${
                    currentAppTheme === 'light'
                      ? 'ring-2 ring-brand-primary bg-bg-secondary shadow-brutal'
                      : 'bg-bg-surface hover:bg-bg-secondary/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 bg-brand-primary pixel-corners" />
                      <h4 className="font-mono text-sm font-bold uppercase text-text-primary">Light Theme</h4>
                    </div>
                    {currentAppTheme === 'light' ? (
                      <span className="px-2 py-0.5 bg-brand-soft text-brand-dark border border-brand-primary/30 font-mono text-[10px] font-bold uppercase pixel-corners">
                        Active
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-text-muted uppercase">Click to apply</span>
                    )}
                  </div>

                  {/* Preview Box */}
                  <div className="rounded border border-[#D7DBD3] bg-[#FFFFFF] p-4 text-[#10130F] font-mono text-xs space-y-2 mb-4 shadow-sm">
                    <div className="flex items-center justify-between text-[11px] pb-2 border-b border-[#D7DBD3]">
                      <span className="font-bold text-[#10130F]">Preview: Light Mode</span>
                      <span className="bg-[#DCEBDD] text-[#173B29] px-1.5 py-0.5 text-[9px] font-bold">#2E7547 GREEN</span>
                    </div>
                    <p className="text-[11px] text-[#626860]">White background with crisp dark typography.</p>
                    <div className="h-2 w-2/3 bg-[#2E7547] rounded-sm"></div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAppTheme('light');
                    }}
                    className={`w-full py-2 px-3 font-mono text-xs font-bold uppercase pixel-corners border-brutal transition-all cursor-pointer ${
                      currentAppTheme === 'light'
                        ? 'bg-brand-primary text-white'
                        : 'bg-bg-primary text-text-primary hover:bg-brand-soft'
                    }`}
                  >
                    {currentAppTheme === 'light' ? '✓ Currently Active' : 'Switch to Light Mode'}
                  </button>
                </div>

                {/* Dark Theme Card */}
                <div
                  onClick={() => setAppTheme('dark')}
                  className={`border-brutal p-5 pixel-corners cursor-pointer transition-all relative ${
                    currentAppTheme === 'dark'
                      ? 'ring-2 ring-brand-primary bg-bg-secondary shadow-brutal'
                      : 'bg-bg-surface hover:bg-bg-secondary/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 bg-brand-primary pixel-corners" />
                      <h4 className="font-mono text-sm font-bold uppercase text-text-primary">Dark Theme</h4>
                    </div>
                    {currentAppTheme === 'dark' ? (
                      <span className="px-2 py-0.5 bg-brand-soft text-brand-dark border border-brand-primary/30 font-mono text-[10px] font-bold uppercase pixel-corners">
                        Active
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-text-muted uppercase">Click to apply</span>
                    )}
                  </div>

                  {/* Preview Box */}
                  <div className="rounded border border-[#293029] bg-[#090B0A] p-4 text-[#F0F1E9] font-mono text-xs space-y-2 mb-4 shadow-sm">
                    <div className="flex items-center justify-between text-[11px] pb-2 border-b border-[#293029]">
                      <span className="font-bold text-[#F0F1E9]">Preview: Dark Mode</span>
                      <span className="bg-[#173322] text-[#DCEBDD] px-1.5 py-0.5 text-[9px] font-bold">#2E7547 GREEN</span>
                    </div>
                    <p className="text-[11px] text-[#9AA19A]">Obsidian background with crisp light typography.</p>
                    <div className="h-2 w-2/3 bg-[#2E7547] rounded-sm"></div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAppTheme('dark');
                    }}
                    className={`w-full py-2 px-3 font-mono text-xs font-bold uppercase pixel-corners border-brutal transition-all cursor-pointer ${
                      currentAppTheme === 'dark'
                        ? 'bg-brand-primary text-white'
                        : 'bg-bg-primary text-text-primary hover:bg-brand-soft'
                    }`}
                  >
                    {currentAppTheme === 'dark' ? '✓ Currently Active' : 'Switch to Dark Mode'}
                  </button>
                </div>
              </div>

              <div className="p-4 bg-bg-secondary border border-border-primary pixel-corners font-mono text-xs text-text-secondary flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-brand-primary" />
                  <span>Active Theme: <strong className="text-text-primary uppercase">{currentAppTheme} mode</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-text-muted">Quick Toggle:</span>
                  <ThemeToggle />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: Devices & Sessions ── */}
      {activeTab === 'devices' && (
        <div className="space-y-6 md:space-y-8">
          {/* CLI Devices */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base md:text-lg font-display font-extrabold uppercase tracking-tight text-text-primary">
                  Authorized CLI Devices
                </h2>
                <p className="text-text-secondary text-xs font-sans">
                  Machines authenticated via <code className="bg-bg-secondary border border-border-primary px-1 font-mono text-text-primary">cloak-env auth login</code>.
                </p>
              </div>
              <span className="font-mono text-xs text-text-secondary bg-bg-secondary px-2 py-0.5 border border-border-primary pixel-corners">
                {cliDevices.length} registered
              </span>
            </div>

            <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
              <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center px-4 gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <span className="text-[11px] font-mono text-text-muted ml-2">devices // authorized-cli</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-bg-secondary border-b border-border-primary text-text-secondary font-mono uppercase text-xs">
                    <tr>
                      <th className="px-4 md:px-6 py-2.5 font-bold">Device Name</th>
                      <th className="px-4 md:px-6 py-2.5 font-bold">IP Address</th>
                      <th className="px-4 md:px-6 py-2.5 font-bold">Last Used</th>
                      <th className="px-4 md:px-6 py-2.5 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-primary text-text-primary">
                    {cliDevices.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 md:px-6 py-6 text-center text-text-secondary font-mono text-xs">
                          No active CLI devices. Run <code className="bg-bg-secondary border border-border-primary px-1.5 py-0.5 font-mono text-text-primary">cloak-env auth login</code> in your terminal.
                        </td>
                      </tr>
                    ) : (
                      cliDevices.map((device) => (
                        <tr key={device.id} className="hover:bg-bg-secondary/40 transition-colors">
                          <td className="px-4 md:px-6 py-3 font-mono font-bold text-xs text-text-primary flex items-center gap-2">
                            <span className="w-2 h-2 bg-brand-primary pixel-corners"></span>
                            {device.name}
                          </td>
                          <td className="px-4 md:px-6 py-3 font-mono text-xs text-text-secondary">{device.lastIp || '127.0.0.1'}</td>
                          <td className="px-4 md:px-6 py-3 font-mono text-xs text-text-secondary">
                            {new Date(device.lastUsedAt).toLocaleString()}
                          </td>
                          <td className="px-4 md:px-6 py-3 text-right">
                            <button
                              onClick={() => setRevokeTarget({ id: device.id, type: 'cli', name: device.name })}
                              className="font-mono text-xs font-bold uppercase text-accent-red hover:underline cursor-pointer"
                            >
                              Revoke
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Web Sessions */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base md:text-lg font-display font-extrabold uppercase tracking-tight text-text-primary">
                  Active Web Sessions
                </h2>
                <p className="text-text-secondary text-xs font-sans">
                  Web browsers currently logged in with active refresh tokens.
                </p>
              </div>
              <span className="font-mono text-xs text-text-secondary bg-bg-secondary px-2 py-0.5 border border-border-primary pixel-corners">
                {webSessions.length} active
              </span>
            </div>

            <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
              <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center px-4 gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <span className="text-[11px] font-mono text-text-muted ml-2">sessions // browser</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-bg-secondary border-b border-border-primary text-text-secondary font-mono uppercase text-xs">
                    <tr>
                      <th className="px-4 md:px-6 py-2.5 font-bold">Browser / Device</th>
                      <th className="px-4 md:px-6 py-2.5 font-bold">IP Address</th>
                      <th className="px-4 md:px-6 py-2.5 font-bold">Session Created</th>
                      <th className="px-4 md:px-6 py-2.5 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-primary text-text-primary">
                    {webSessions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 md:px-6 py-6 text-center text-text-secondary font-mono text-xs">
                          No active web sessions recorded.
                        </td>
                      </tr>
                    ) : (
                      webSessions.map((session, index) => (
                        <tr key={session.id} className="hover:bg-bg-secondary/40 transition-colors">
                          <td className="px-4 md:px-6 py-3 truncate max-w-[240px] font-mono text-xs text-text-primary" title={session.userAgent || 'unknown'}>
                            <div className="flex items-center gap-2">
                              <span>{session.userAgent || 'Web Browser'}</span>
                              {index === 0 && (
                                <span className="font-mono text-[9px] font-bold text-brand-dark bg-brand-soft px-1.5 py-0.2 border border-brand-primary/20 uppercase">
                                  Current
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 md:px-6 py-3 font-mono text-xs text-text-secondary">{session.ipAddress || '127.0.0.1'}</td>
                          <td className="px-4 md:px-6 py-3 font-mono text-xs text-text-secondary">
                            {new Date(session.createdAt).toLocaleString()}
                          </td>
                          <td className="px-4 md:px-6 py-3 text-right">
                            <button
                              onClick={() => setRevokeTarget({ id: session.id, type: 'web', name: session.ipAddress || session.id })}
                              className="font-mono text-xs font-bold uppercase text-accent-red hover:underline cursor-pointer"
                            >
                              Revoke
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 3: Security & Password ── */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
              <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center px-4 gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <span className="text-[11px] font-mono text-text-muted ml-2">security // change-password</span>
              </div>

              <div className="p-5 sm:p-6">
                <h3 className="text-base sm:text-lg font-display font-extrabold uppercase tracking-tight text-text-primary mb-1">
                  Update Account Password
                </h3>
                <p className="text-text-secondary text-xs font-sans mb-5 leading-relaxed">
                  Passwords are cryptographic master secrets used to protect token issuance and verify step-up approvals.
                </p>

                {passwordSuccess && (
                  <div className="mb-5 p-3 pixel-corners bg-brand-soft border border-brand-primary/30 text-brand-dark font-mono text-xs flex items-center gap-2">
                    <svg className="w-4 h-4 shrink-0 text-brand-primary" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    <span>{passwordSuccess}</span>
                  </div>
                )}

                {passwordError && (
                  <div className="mb-5 p-3 pixel-corners bg-red-500/10 border border-red-500/30 text-accent-red font-mono text-xs flex items-center gap-2">
                    <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                    </svg>
                    <span>{passwordError}</span>
                  </div>
                )}

                <form onSubmit={handlePasswordChange} className="space-y-4">
                  <div>
                    <label className="block text-xs font-mono font-bold uppercase text-text-primary mb-1.5">
                      Current Password
                    </label>
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full bg-bg-primary border border-border-primary px-3 py-2 text-text-primary font-mono text-xs focus:outline-none focus:border-brand-primary pixel-corners"
                      placeholder="••••••••••••"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono font-bold uppercase text-text-primary mb-1.5">
                      New Password (min 8 chars)
                    </label>
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full bg-bg-primary border border-border-primary px-3 py-2 text-text-primary font-mono text-xs focus:outline-none focus:border-brand-primary pixel-corners"
                      placeholder="••••••••••••"
                      required
                      minLength={8}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono font-bold uppercase text-text-primary mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full bg-bg-primary border border-border-primary px-3 py-2 text-text-primary font-mono text-xs focus:outline-none focus:border-brand-primary pixel-corners"
                      placeholder="••••••••••••"
                      required
                      minLength={8}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 cursor-pointer select-none font-mono text-xs text-text-secondary">
                      <input
                        type="checkbox"
                        checked={showPasswords}
                        onChange={(e) => setShowPasswords(e.target.checked)}
                        className="rounded accent-brand-primary cursor-pointer"
                      />
                      <span>Show passwords</span>
                    </label>

                    <button
                      type="submit"
                      disabled={passwordLoading || !currentPassword || newPassword.length < 8 || newPassword !== confirmPassword}
                      className="px-4 py-2 text-xs font-mono font-bold uppercase bg-brand-primary hover:bg-brand-bright text-white border-brutal shadow-brutal disabled:opacity-40 disabled:cursor-not-allowed transition-all pixel-corners cursor-pointer"
                    >
                      {passwordLoading ? 'Updating...' : 'Update Password'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>

          {/* Security Overview */}
          <div className="space-y-6">
            <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
              <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center px-4 gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
                <span className="text-[11px] font-mono text-text-muted ml-2">security // vault-spec</span>
              </div>

              <div className="p-5 space-y-3 font-mono text-xs">
                <div className="p-2.5 bg-brand-soft border border-brand-primary/20 pixel-corners">
                  <span className="font-bold text-brand-dark block text-[11px] mb-1">ARGON2ID HASHING</span>
                  <p className="text-brand-dark text-[10px] leading-relaxed">
                    Account passwords are mathematically salted and hashed with Argon2id to resist hardware GPU brute-force attacks.
                  </p>
                </div>

                <div className="p-2.5 bg-bg-secondary border border-border-primary pixel-corners">
                  <span className="font-bold text-text-primary block text-[11px] mb-1">SHORT-LIVED JWTs</span>
                  <p className="text-text-secondary text-[10px] leading-relaxed">
                    Web access tokens expire every 15 minutes and rotate transparently via httpOnly cookies.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
