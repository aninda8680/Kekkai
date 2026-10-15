import React from 'react';
import { CliSetupClient } from './CliSetupClient';

export default function CliSetupPage() {
  return (
    <div className="max-w-5xl mx-auto space-y-5 md:space-y-6">
      <div className="pb-3 md:pb-4 border-b border-border-primary">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-mono text-[10px] font-bold text-brand-dark bg-brand-soft px-2 py-0.5 border border-brand-primary/20 uppercase pixel-corners">
            DEVELOPER TOOLKIT // CLI & VAULT
          </span>
        </div>
        <h1 className="text-xl md:text-2xl lg:text-3xl font-display font-extrabold uppercase tracking-tight text-text-primary">
          CLI Setup & Vault Config
        </h1>
        <p className="text-text-secondary text-xs sm:text-sm font-sans mt-0.5">
          Terminal-first developer commands for encrypted vault synchronization, device authorization, and in-memory runtime execution.
        </p>
      </div>

      <CliSetupClient />
    </div>
  );
}
