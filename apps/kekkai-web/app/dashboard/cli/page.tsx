import React from 'react';
import { CliSetupClient } from './CliSetupClient';

export default function CliSetupPage() {
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="pb-4 border-b border-[var(--d-border)]">
        <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[var(--d-text)]">
          CLI &amp; Vault Config
        </h1>
        <p className="text-[var(--d-muted)] text-xs mt-1">
          Terminal-first commands for encrypted vault synchronization, device authorization, and in-memory runtime execution.
        </p>
      </div>

      <CliSetupClient />
    </div>
  );
}
