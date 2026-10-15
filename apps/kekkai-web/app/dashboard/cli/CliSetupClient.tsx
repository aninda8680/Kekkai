'use client';

import React, { useState } from 'react';

interface CliCommand {
  label: string;
  command: string;
  description: string;
  tag?: string;
}

export function CliSetupClient() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const authCommands: CliCommand[] = [
    {
      label: 'Authenticate Terminal',
      command: 'cloak-env auth login',
      description: 'Initiates RFC 8628 OAuth Device Flow with cryptographic hardware-bound approval.',
      tag: 'REQUIRED',
    },
    {
      label: 'Verify Auth Status',
      command: 'cloak-env auth status',
      description: 'Displays authenticated identity, username, and verified email.',
    },
    {
      label: 'Diagnostics & Health',
      command: 'cloak-env doctor',
      description: 'Checks connectivity, active endpoints, and secure enclave availability.',
    },
    {
      label: 'Terminal Logout',
      command: 'cloak-env auth logout',
      description: 'Flushes cached device tokens and revokes current CLI session.',
    },
  ];

  const vaultCommands: CliCommand[] = [
    {
      label: 'Link Project to Vault',
      command: 'cloak-env init',
      description: 'Connects current repository to a remote project and generates .cloak-env.json config.',
      tag: 'SETUP',
    },
    {
      label: 'Execute with In-Memory Secrets',
      command: 'cloak-env run -- npm run dev',
      description: 'Injects decrypted environment variables directly into child process memory. Never writes to disk.',
      tag: 'RECOMMENDED',
    },
    {
      label: 'Query Single Secret',
      command: 'cloak-env get DATABASE_URL',
      description: 'Fetches and decrypts a specific secret value directly into terminal output.',
    },
    {
      label: 'Set or Update Secret',
      command: 'cloak-env set STRIPE_KEY=sk_test_123 --env development',
      description: 'Encrypts payload client-side before transmitting to envelope vault.',
    },
    {
      label: 'Pull Encrypted Environment',
      command: 'cloak-env pull --env development',
      description: 'Retrieves metadata and sync state for the target environment.',
    },
    {
      label: 'Push Local Variables',
      command: 'cloak-env push --env development',
      description: 'Bulk syncs key-value pairs with audit hash-chain tracking.',
    },
  ];

  return (
    <div className="space-y-6 md:space-y-8">
      {/* ── Section 1: Authentication & Device Setup ── */}
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
        <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
            <span className="text-[11px] font-mono text-text-muted ml-2">cli // terminal-authentication</span>
          </div>
          <span className="font-mono text-[10px] text-brand-dark bg-brand-soft border border-brand-primary/20 px-2 py-0.5 pixel-corners uppercase font-bold">
            STEP 1: AUTH
          </span>
        </div>

        <div className="p-5 sm:p-6 md:p-8 space-y-6">
          <div>
            <h2 className="text-base sm:text-lg font-display font-extrabold uppercase tracking-tight text-text-primary mb-1">
              Terminal Authentication
            </h2>
            <p className="text-text-secondary text-xs sm:text-sm font-sans leading-relaxed">
              Login to your CLOAK-ENV account from any terminal or CI/CD environment. The CLI uses secure device codes—no passwords or long-lived credentials stored in plain text.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {authCommands.map((item, idx) => {
              const key = `auth_${idx}`;
              return (
                <div
                  key={key}
                  className="p-4 bg-bg-primary border border-border-primary pixel-corners flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-xs font-bold uppercase text-text-primary">{item.label}</span>
                      {item.tag && (
                        <span className="font-mono text-[9px] font-bold text-brand-dark bg-brand-soft border border-brand-primary/20 px-1.5 py-0.5 pixel-corners uppercase">
                          {item.tag}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-text-secondary font-sans leading-normal">{item.description}</p>
                  </div>

                  <div className="bg-bg-secondary border border-border-primary p-2.5 flex items-center justify-between gap-2 font-mono text-xs pixel-corners">
                    <code className="text-brand-dark dark:text-brand-bright truncate select-all">{item.command}</code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(item.command, key)}
                      className="shrink-0 px-2.5 py-1 text-[11px] font-mono font-bold uppercase bg-bg-surface hover:bg-brand-soft text-text-primary hover:text-brand-dark border border-border-primary transition-colors pixel-corners cursor-pointer"
                    >
                      {copiedKey === key ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Section 2: Vault Configuration & Runtime Commands ── */}
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
        <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
            <span className="text-[11px] font-mono text-text-muted ml-2">vault // runtime-commands</span>
          </div>
          <span className="font-mono text-[10px] text-brand-dark bg-brand-soft border border-brand-primary/20 px-2 py-0.5 pixel-corners uppercase font-bold">
            STEP 2: RUNTIME
          </span>
        </div>

        <div className="p-5 sm:p-6 md:p-8 space-y-6">
          <div>
            <h2 className="text-base sm:text-lg font-display font-extrabold uppercase tracking-tight text-text-primary mb-1">
              Vault Configuration & Secret Injection
            </h2>
            <p className="text-text-secondary text-xs sm:text-sm font-sans leading-relaxed">
              Run applications with environment variables injected straight into process memory without ever creating vulnerable <code className="text-text-primary font-mono bg-bg-secondary px-1 border border-border-primary">.env</code> files on your filesystem.
            </p>
          </div>

          <div className="space-y-4">
            {vaultCommands.map((item, idx) => {
              const key = `vault_${idx}`;
              return (
                <div
                  key={key}
                  className="p-4 bg-bg-primary border border-border-primary pixel-corners flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1 max-w-xl">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold uppercase text-text-primary">{item.label}</span>
                      {item.tag && (
                        <span className="font-mono text-[9px] font-bold text-brand-dark bg-brand-soft border border-brand-primary/20 px-1.5 py-0.5 pixel-corners uppercase">
                          {item.tag}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-text-secondary font-sans">{item.description}</p>
                  </div>

                  <div className="bg-bg-secondary border border-border-primary p-2.5 flex items-center justify-between gap-3 font-mono text-xs pixel-corners min-w-[280px]">
                    <code className="text-brand-dark dark:text-brand-bright truncate select-all">{item.command}</code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(item.command, key)}
                      className="shrink-0 px-2.5 py-1 text-[11px] font-mono font-bold uppercase bg-bg-surface hover:bg-brand-soft text-text-primary hover:text-brand-dark border border-border-primary transition-colors pixel-corners cursor-pointer"
                    >
                      {copiedKey === key ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Section 3: Architecture & Security Guarantees ── */}
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
        <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center px-4 gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary"></div>
          <span className="text-[11px] font-mono text-text-muted ml-2">architecture // security-guarantees</span>
        </div>

        <div className="p-5 sm:p-6 md:p-8 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-bg-secondary border border-border-primary pixel-corners space-y-2">
            <span className="font-mono text-xs font-bold text-brand-dark uppercase block">
              1. Never On Disk
            </span>
            <p className="text-[11px] text-text-secondary font-sans leading-relaxed">
              Secrets are retrieved via authenticated TLS sessions and injected only into child process memory. No plaintext values exist on disk.
            </p>
          </div>

          <div className="p-4 bg-bg-secondary border border-border-primary pixel-corners space-y-2">
            <span className="font-mono text-xs font-bold text-brand-dark uppercase block">
              2. Device Fingerprint
            </span>
            <p className="text-[11px] text-text-secondary font-sans leading-relaxed">
              Each terminal session requires an authorized device token. Revoke device access immediately from Settings at any time.
            </p>
          </div>

          <div className="p-4 bg-bg-secondary border border-border-primary pixel-corners space-y-2">
            <span className="font-mono text-xs font-bold text-brand-dark uppercase block">
              3. Chained Audit Hash
            </span>
            <p className="text-[11px] text-text-secondary font-sans leading-relaxed">
              Every secret read, write, and injection is immutably logged with SHA-256 cryptographic chain verification for full compliance.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
