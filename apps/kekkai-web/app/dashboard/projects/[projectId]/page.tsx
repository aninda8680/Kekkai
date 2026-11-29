import React from "react";
import Link from "next/link";
import { getProject, getEnvironments, getProjectInvites } from "../../../actions";
import { CopyCliButton } from "@/components/CopyCliButton";
import { QuickSetupGuide } from "@/components/QuickSetupGuide";

export default async function ProjectOverviewPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const resolvedParams = await params;
  const project = await getProject(resolvedParams.projectId);
  const environments = await getEnvironments(resolvedParams.projectId);
  const invites = await getProjectInvites(resolvedParams.projectId).catch(() => []);
  
  if (!project) {
    return (
      <div className="max-w-4xl mx-auto py-20 text-center">
        <div className="inline-block p-8 rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)]">
          <h1 className="text-lg font-semibold mb-2 text-[var(--d-text)]">Project not found</h1>
          <p className="text-xs text-[var(--d-muted)] mb-5">The requested vault does not exist or has been deleted.</p>
          <Link 
            href="/dashboard" 
            className="font-mono text-xs bg-[var(--d-elevated)] text-[var(--d-text)] px-3.5 py-2 rounded-md border border-[var(--d-border)] hover:border-[var(--d-border-strong)] transition-colors inline-block"
          >
            &larr; Back to Projects
          </Link>
        </div>
      </div>
    );
  }

  // Calculate total secrets across all environments
  let totalSecrets = 0;
  if (environments && environments.length > 0) {
    for (const env of environments) {
      totalSecrets += env.secretCount || 0;
    }
  }

  const isNewProject = totalSecrets === 0;

  return (
    <div className="space-y-6">
      {isNewProject ? (
        <QuickSetupGuide
          project={project}
          environments={environments || []}
          invites={invites || []}
        />
      ) : (
        <div className="space-y-6">
          <ProjectDashboard project={project} environments={environments} />
          
          {/* Quick Setup Reference collapsible/viewable anytime */}
          <details className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden group">
            <summary className="px-4 py-3 bg-[var(--d-elevated)] flex items-center justify-between cursor-pointer select-none">
              <div className="flex items-center gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--d-accent)]" />
                <span className="text-xs font-medium text-[var(--d-text)]">
                  CLI Quick Setup &amp; Repository Connect
                </span>
                <span className="text-[10px] font-mono text-[var(--d-muted)] bg-[var(--d-bg)] px-1.5 py-0.5 rounded border border-[var(--d-border)]">
                  reference
                </span>
              </div>
              <span className="font-mono text-[10px] text-[var(--d-muted)] group-open:rotate-180 transition-transform">
                &#9660;
              </span>
            </summary>
            <div className="p-3 sm:p-4 border-t border-[var(--d-border)]">
              <QuickSetupGuide
                project={project}
                environments={environments || []}
                invites={invites || []}
              />
            </div>
          </details>
        </div>
      )}
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ProjectDashboard({ project, environments }: { project: any; environments: any[] }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="col-span-1 lg:col-span-2 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--d-text)]">
            Environments
          </h2>
          <Link
            href={`/dashboard/projects/${project.id}/environments`}
            className="font-mono text-xs text-[var(--d-accent)] hover:underline flex items-center gap-1"
          >
            Manage ({environments?.length || 0}) &rarr;
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {environments?.map((env: any) => (
            <Link 
              key={env.id}
              href={`/dashboard/projects/${project.id}/environments/${env.id}/secrets`}
              className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-4 hover:border-[var(--d-border-strong)] transition-colors group block"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className={`w-1.5 h-1.5 rounded-full ${env.protected ? 'bg-[var(--d-accent)]' : 'bg-[var(--d-muted)]'}`} />
                  <h3 className="font-mono font-medium capitalize text-[var(--d-text)] text-sm group-hover:text-[var(--d-accent)] transition-colors">
                    {env.name}
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-[var(--d-muted)] tabular-nums">
                  {env.secretCount || 0} secrets
                </span>
              </div>
              <p className="text-[11px] text-[var(--d-muted)] font-mono truncate">{env.id}</p>
              <div className="mt-3 pt-2.5 border-t border-[var(--d-border)] flex items-center justify-between text-[11px] font-mono text-[var(--d-muted)] group-hover:text-[var(--d-text)]">
                <span>View secrets</span>
                <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <div className="col-span-1 space-y-3">
        <h2 className="text-sm font-semibold text-[var(--d-text)]">
          Project Info
        </h2>
        
        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <span className="text-[var(--d-muted)]">Created</span>
            <span className="font-mono text-[var(--d-text)]">{new Date(project.createdAt).toLocaleDateString()}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[var(--d-muted)]">Slug</span>
            <span className="font-mono text-[11px] text-[var(--d-text)] bg-[var(--d-elevated)] px-2 py-0.5 rounded border border-[var(--d-border)]">
              {project.slug}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[var(--d-muted)]">Vault ID</span>
            <span className="font-mono text-[11px] text-[var(--d-muted)] truncate max-w-[140px]" title={project.id}>
              {project.id}
            </span>
          </div>

          <hr className="border-[var(--d-border)]" />

          <div>
            <h3 className="text-[11px] font-medium mb-2 text-[var(--d-muted)]">Quick CLI Sync</h3>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between bg-[var(--d-bg)] border border-[var(--d-border)] rounded px-2.5 py-1.5 gap-2">
                <code className="text-[11px] font-mono truncate text-[var(--d-text)]" title={`cloak-env link ${project.slug}`}>
                  cloak-env link {project.slug}
                </code>
                <CopyCliButton command={`cloak-env link ${project.slug}`} label="Copy" variant="compact" />
              </div>
              <div className="flex items-center justify-between bg-[var(--d-bg)] border border-[var(--d-border)] rounded px-2.5 py-1.5 gap-2">
                <code className="text-[11px] font-mono truncate text-[var(--d-text)]">
                  cloak-env pull
                </code>
                <CopyCliButton command="cloak-env pull" label="Copy" variant="compact" />
              </div>
              <div className="flex items-center justify-between bg-[var(--d-bg)] border border-[var(--d-border)] rounded px-2.5 py-1.5 gap-2">
                <code className="text-[11px] font-mono truncate text-[var(--d-text)]">
                  cloak-env push
                </code>
                <CopyCliButton command="cloak-env push" label="Copy" variant="compact" />
              </div>
              <div className="flex items-center justify-between bg-[var(--d-bg)] border border-[var(--d-border)] rounded px-2.5 py-1.5 gap-2">
                <code className="text-[11px] font-mono truncate text-[var(--d-text)]">
                  cloak-env status
                </code>
                <CopyCliButton command="cloak-env status" label="Copy" variant="compact" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
