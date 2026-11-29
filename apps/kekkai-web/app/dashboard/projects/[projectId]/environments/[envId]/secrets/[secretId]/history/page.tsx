import React from 'react';
import Link from 'next/link';
import { getSecretHistory } from '@/app/actions';

export default async function SecretHistoryPage({
  params,
}: {
  params: Promise<{ projectId: string; envId: string; secretId: string }>;
}) {
  const { projectId, envId, secretId } = await params;
  const history = await getSecretHistory(projectId, envId, secretId);

  if (!history || history.length === 0) {
    return (
      <div className="max-w-3xl mx-auto p-12 text-center rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)]">
        <p className="font-mono text-xs text-[var(--d-muted)]">No history found for this secret.</p>
        <Link
          href={`/dashboard/projects/${projectId}/environments/${envId}/secrets`}
          className="mt-4 inline-block font-mono text-xs bg-[var(--d-elevated)] text-[var(--d-text)] px-3.5 py-2 rounded-md border border-[var(--d-border)] hover:border-[var(--d-border-strong)] transition-colors"
        >
          &larr; Back to Secrets
        </Link>
      </div>
    );
  }

  const keyName = history[0].secret.key;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--d-border)]">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--d-text)]">
            History: <span className="font-mono text-[var(--d-accent)]">{keyName}</span>
          </h1>
          <p className="text-[var(--d-muted)] font-mono text-xs mt-1">
            Tamper-evident record of changes. Secret values are never sent to the browser.
          </p>
        </div>

        <Link
          href={`/dashboard/projects/${projectId}/environments/${envId}/secrets`}
          className="font-mono text-xs px-3 py-1.5 rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] hover:border-[var(--d-border-strong)] text-[var(--d-text)] transition-colors self-start sm:self-auto"
        >
          &larr; Back to Secrets
        </Link>
      </div>

      <div className="relative border-l border-[var(--d-border)] ml-3 space-y-4">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {history.map((version: any, index: number) => {
          const isLatest = index === 0;

          return (
            <div key={version.id} className="relative pl-6">
              <div 
                className={`absolute left-[-5px] top-4 w-2.5 h-2.5 rounded-full border ${
                  isLatest 
                    ? 'bg-[var(--d-accent)] border-[var(--d-accent)]' 
                    : 'bg-[var(--d-surface)] border-[var(--d-border-strong)]'
                }`} 
              />
              
              <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
                <div className="px-4 py-2.5 bg-[var(--d-elevated)] border-b border-[var(--d-border)] flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-medium text-xs text-[var(--d-text)]">
                      v{version.version}
                    </span>
                    {isLatest && (
                      <span className="text-[10px] font-mono text-[var(--d-accent)] bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] px-1.5 py-0.5 rounded">
                        Current
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-[var(--d-muted)]">
                    {new Date(version.createdAt).toLocaleString()}
                  </span>
                </div>

                <div className="p-4 space-y-2 text-xs font-mono">
                  <div className="flex gap-2">
                    <span className="text-[var(--d-muted)] w-28">Updated by</span>
                    <span className="text-[var(--d-text)]">{version.createdBy?.email || 'System'}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="text-[var(--d-muted)] w-28">AAD context</span>
                    <span className="text-[var(--d-text)] break-all">
                      {version.aad ? 'Bound (Anti-tamper active)' : 'Legacy (Unbound)'}
                    </span>
                  </div>
                  <div className="flex gap-2 items-center">
                    <span className="text-[var(--d-muted)] w-28">Value</span>
                    <span className="text-[var(--d-muted)] tracking-widest">&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;</span>
                  </div>

                  <div className="pt-2.5 mt-2.5 border-t border-[var(--d-border)] flex justify-between items-center text-[11px]">
                    <span className="text-[var(--d-muted)]">
                      KEK v{version.kekVersion}
                    </span>
                    {!isLatest && (
                      <span className="text-[var(--d-muted)]">
                        Rollback available via CLI
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
