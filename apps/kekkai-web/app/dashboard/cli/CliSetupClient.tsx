'use client';

import React from 'react';
import { CopyCliButton } from '@/components/CopyCliButton';

interface CliCommand {
  label: string;
  command: string;
  description: string;
  tag?: string;
}

export function CliSetupClient() {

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
    <div className="space-y-6">
      {/* ── Section 1: Authentication & Device Setup ── */}
      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--d-border)] bg-[var(--d-elevated)] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--d-text)]">
              Terminal Authentication
            </h2>
            <p className="text-[11px] text-[var(--d-muted)] mt-0.5">
              RFC 8628 OAuth Device Flow &mdash; no passwords or long-lived credentials stored in plain text.
            </p>
          </div>
          <span className="font-mono text-[10px] text-[var(--d-accent)] bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] px-2 py-0.5 rounded">
            Step 1
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {authCommands.map((item, idx) => (
            <div
              key={`auth_${idx}`}
              className="p-4 bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-medium text-[var(--d-text)]">{item.label}</span>
                  {item.tag && (
                    <span className="font-mono text-[10px] text-[var(--d-accent)] bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] px-1.5 py-0.5 rounded">
                      {item.tag}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--d-muted)] leading-relaxed">{item.description}</p>
              </div>

              <div className="bg-[var(--d-surface)] border border-[var(--d-border)] px-3 py-2 rounded flex items-center justify-between gap-2 font-mono text-xs">
                <code className="text-[var(--d-accent)] truncate select-all">$ {item.command}</code>
                <CopyCliButton command={item.command} label="Copy" variant="compact" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Section 2: Vault Configuration & Runtime Commands ── */}
      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--d-border)] bg-[var(--d-elevated)] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--d-text)]">
              Vault Configuration &amp; Runtime Injection
            </h2>
            <p className="text-[11px] text-[var(--d-muted)] mt-0.5">
              Inject decrypted variables straight into process memory without writing <code className="font-mono text-[var(--d-text)]">.env</code> files to disk.
            </p>
          </div>
          <span className="font-mono text-[10px] text-[var(--d-accent)] bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] px-2 py-0.5 rounded">
            Step 2
          </span>
        </div>

        <div className="divide-y divide-[var(--d-border)]">
          {vaultCommands.map((item, idx) => (
            <div
              key={`vault_${idx}`}
              className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[var(--d-elevated)] transition-colors"
            >
              <div className="space-y-0.5 max-w-xl">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-[var(--d-text)]">{item.label}</span>
                  {item.tag && (
                    <span className="font-mono text-[10px] text-[var(--d-accent)] bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] px-1.5 py-0.5 rounded">
                      {item.tag}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--d-muted)]">{item.description}</p>
              </div>

              <div className="bg-[var(--d-bg)] border border-[var(--d-border)] px-3 py-2 rounded flex items-center justify-between gap-3 font-mono text-xs md:min-w-[300px]">
                <code className="text-[var(--d-accent)] truncate select-all">$ {item.command}</code>
                <CopyCliButton command={item.command} label="Copy" variant="compact" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Section 3: Architecture & Security Guarantees ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-px rounded-lg border border-[var(--d-border)] bg-[var(--d-border)] overflow-hidden">
        <div className="p-4 bg-[var(--d-surface)] space-y-1.5">
          <span className="font-mono text-[11px] font-medium text-[var(--d-accent)] block">
            01. Never on disk
          </span>
          <p className="text-xs text-[var(--d-muted)] leading-relaxed">
            Secrets are retrieved over authenticated TLS sessions and injected only into child process memory.
          </p>
        </div>

        <div className="p-4 bg-[var(--d-surface)] space-y-1.5">
          <span className="font-mono text-[11px] font-medium text-[var(--d-accent)] block">
            02. Device fingerprint
          </span>
          <p className="text-xs text-[var(--d-muted)] leading-relaxed">
            Each terminal session requires an authorized device token. Revoke device access anytime from Settings.
          </p>
        </div>

        <div className="p-4 bg-[var(--d-surface)] space-y-1.5">
          <span className="font-mono text-[11px] font-medium text-[var(--d-accent)] block">
            03. Chained audit hash
          </span>
          <p className="text-xs text-[var(--d-muted)] leading-relaxed">
            Every secret read, write, and injection is immutably logged with SHA-256 chain verification.
          </p>
        </div>
      </div>
    </div>
  );
}
