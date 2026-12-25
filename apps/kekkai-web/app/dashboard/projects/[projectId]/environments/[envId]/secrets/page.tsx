/**
 * Secrets table page — metadata ONLY.
 *
 * SECURITY INVARIANT (enforced by construction):
 * - This page never calls /reveal or any value-bearing endpoint
 * - The "Copy CLI command" action is the ONLY way to get a value
 * - No "reveal" button exists in the DOM
 * - Masked dots animate on hover to signal "intentionally hidden" (not a missing feature)
 */
import React from "react";
import Link from "next/link";
import { getSecretsMetadata, getIntegrations } from "@/app/actions";
import { CopyCliButton } from "@/components/CopyCliButton";
import { ProviderMark } from "@/components/ProviderMark";

interface PageProps {
  params: Promise<{ envId: string; projectId: string }>;
}

export default async function SecretsPage({ params }: PageProps) {
  const { projectId, envId } = await params;
  const [{ secrets, environmentName, projectName }, integrations] = await Promise.all([
    getSecretsMetadata(projectId, envId),
    getIntegrations(projectId).catch(() => null),
  ]);
  const envBridges = Array.isArray(integrations)
    ? integrations.filter((item) => item.environmentId === envId)
    : [];

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--d-border)]">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--d-muted)] mb-1">
            <Link href={`/dashboard/projects/${projectId}`} className="hover:text-[var(--d-text)] transition-colors">
              {projectName}
            </Link>
            <span>/</span>
            <span className="text-[var(--d-text)]">{environmentName}</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--d-text)] capitalize">
            {environmentName}
          </h1>
          <p className="text-xs font-mono text-[var(--d-muted)] mt-0.5">
            {secrets.length} {secrets.length === 1 ? 'secret' : 'secrets'} &mdash; values decrypt only in terminal
          </p>
        </div>

        <Link
          href={`/dashboard/projects/${projectId}`}
          className="font-mono text-xs px-3 py-1.5 rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] hover:border-[var(--d-border-strong)] text-[var(--d-text)] transition-colors self-start sm:self-auto"
        >
          &larr; Project Overview
        </Link>
      </div>

      {envBridges.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--d-muted)]">
              Cloud Bridges
            </span>
            {envBridges.map((bridge) => (
              <Link
                key={bridge.id}
                href={`/dashboard/projects/${projectId}/settings/integrations`}
                className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                  bridge.lastSyncStatus === 'ERROR'
                    ? 'border-red-500/30 bg-red-500/10 text-red-400'
                    : 'border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] text-[var(--d-accent)]'
                }`}
              >
                <ProviderMark provider={bridge.provider} className="w-3 h-3" />
                <span>{bridge.name}</span>
                <span className="opacity-75">
                  ({bridge.lastSyncStatus === 'ERROR' ? 'error' : bridge.autoSync ? 'auto-sync' : 'manual'})
                </span>
              </Link>
            ))}
          </div>
          <Link
            href={`/dashboard/projects/${projectId}/settings/integrations`}
            className="font-mono text-[11px] text-[var(--d-muted)] hover:text-[var(--d-accent)] transition-colors"
          >
            Manage bridges &rarr;
          </Link>
        </div>
      )}

      {/* Secrets table */}
      {secrets.length === 0 ? (
        <EmptySecretsState environmentName={environmentName} />
      ) : (
        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left" aria-label="Secrets table">
              <thead>
                <tr className="border-b border-[var(--d-border)] bg-[var(--d-elevated)] text-[var(--d-muted)] font-mono text-[11px]">
                  <th className="px-4 md:px-5 py-3 font-medium">Key</th>
                  <th className="px-4 md:px-5 py-3 font-medium">Value</th>
                  <th className="px-4 md:px-5 py-3 font-medium">Version</th>
                  <th className="px-4 md:px-5 py-3 font-medium">Updated</th>
                  <th className="text-right px-4 md:px-5 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--d-border)] text-[var(--d-text)]">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {secrets.map((secret: any) => (
                  <SecretRow
                    key={secret.id}
                    secret={secret}
                    environmentName={environmentName}
                    projectId={projectId}
                    envId={envId}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-[var(--d-border)] bg-[var(--d-elevated)] px-5 py-2.5 font-mono text-[11px] text-[var(--d-accent)]">
            ✓ Zero-knowledge web view &mdash; copy the CLI command to decrypt locally
          </div>
        </div>
      )}
    </div>
  );
}

function SecretRow({ secret, environmentName, projectId, envId }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  secret: any;
  environmentName: string;
  projectId: string;
  envId: string;
}) {
  const cliCommand = `cloak-env get ${secret.key} --env ${environmentName}`;

  return (
    <tr className="group hover:bg-[var(--d-elevated)] transition-colors" id={`secret-row-${secret.id}`}>
      {/* Key name — monospace */}
      <td className="px-4 md:px-5 py-3.5">
        <code className="font-mono text-xs font-medium text-[var(--d-text)]">{secret.key}</code>
      </td>

      {/* Masked value */}
      <td className="px-4 md:px-5 py-3.5">
        <span
          className="font-mono text-[var(--d-muted)] tracking-widest select-none text-[11px]"
          aria-label="Secret value hidden — use CLI to access"
          title="Values only decrypt in your terminal. Use: cloak-env get KEY"
        >
          &bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;
        </span>
      </td>

      {/* Version */}
      <td className="px-4 md:px-5 py-3.5">
        <span className="text-[11px] font-mono text-[var(--d-muted)] bg-[var(--d-elevated)] border border-[var(--d-border)] px-2 py-0.5 rounded tabular-nums">
          v{secret.latestVersion}
        </span>
      </td>

      {/* Updated */}
      <td className="px-4 md:px-5 py-3.5">
        <span className="text-[11px] font-mono text-[var(--d-muted)] tabular-nums">
          {new Date(secret.updatedAt).toLocaleDateString(undefined, {
            month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
          })}
        </span>
      </td>

      {/* Actions */}
      <td className="px-4 md:px-5 py-3.5 text-right">
        <div className="flex items-center justify-end gap-2">
          <CopyCliButton command={cliCommand} secretKey={secret.key} />
          <Link
            href={`/dashboard/projects/${projectId}/environments/${envId}/secrets/${secret.id}/history`}
            id={`secret-history-${secret.id}`}
            className="px-2.5 py-1 text-xs font-mono text-[var(--d-muted)] hover:text-[var(--d-text)] bg-[var(--d-elevated)] hover:bg-[var(--d-surface)] border border-[var(--d-border)] rounded transition-colors"
            aria-label={`View history for ${secret.key}`}
          >
            History
          </Link>
        </div>
      </td>
    </tr>
  );
}

function EmptySecretsState({ environmentName }: { environmentName: string }) {
  const pushCommand = `cloak-env push --env ${environmentName}`;
  return (
    <div className="text-center py-14 rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] px-6">
      <h3 className="text-sm font-semibold mb-1.5 text-[var(--d-text)]">
        No secrets in {environmentName}
      </h3>
      <p className="text-xs text-[var(--d-muted)] mb-4 max-w-md mx-auto">
        Push secrets directly from your local terminal vault into this environment:
      </p>
      <div className="inline-flex items-center gap-2 bg-[var(--d-bg)] border border-[var(--d-border)] px-3 py-1.5 rounded-md">
        <code className="text-xs text-[var(--d-text)] font-mono select-all">
          {pushCommand}
        </code>
        <CopyCliButton command={pushCommand} label="Copy" variant="compact" />
      </div>
    </div>
  );
}
