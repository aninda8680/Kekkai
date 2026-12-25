import Link from 'next/link';
import { Lock, ShieldCheck } from 'lucide-react';
import { getEnvironments, getIntegrations } from '@/app/actions';
import { IntegrationsClient } from './IntegrationsClient';

export default async function IntegrationsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const integrations = await getIntegrations(projectId);
  const environments = integrations ? await getEnvironments(projectId).catch(() => []) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--d-border)] pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--d-text)]">
              Cloud Secret Bridges
            </h2>
            <span className="inline-flex items-center gap-1 rounded border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--d-accent)]">
              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
              AAD-Sealed
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--d-muted)]">
            Continuously relay encrypted CLOAK-ENV environments to Vercel projects and Render services.
          </p>
        </div>

        <Link
          href={`/dashboard/projects/${projectId}/audit`}
          className="font-mono text-[11px] text-[var(--d-muted)] hover:text-[var(--d-text)] border border-[var(--d-border)] bg-[var(--d-surface)] hover:border-[var(--d-border-strong)] rounded-md px-2.5 py-1.5 transition-colors self-start sm:self-auto"
        >
          View Sync Audit Trail &rarr;
        </Link>
      </div>

      {integrations ? (
        <IntegrationsClient
          projectId={projectId}
          integrations={integrations}
          environments={Array.isArray(environments) ? environments : []}
        />
      ) : (
        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-8 text-center max-w-lg mx-auto">
          <div className="w-9 h-9 rounded-md border border-[var(--d-border)] bg-[var(--d-elevated)] flex items-center justify-center mx-auto mb-3 text-[var(--d-muted)]">
            <Lock className="w-4 h-4" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-semibold text-[var(--d-text)]">
            Owner or Admin Access Required
          </h3>
          <p className="mt-1 text-xs text-[var(--d-muted)] leading-relaxed">
            Cloud provider bridges hold scoped deployment tokens sealed with your project key. Ask a project owner or admin to configure Vercel or Render relays.
          </p>
        </div>
      )}
    </div>
  );
}
