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
        <div className="inline-block p-8 border-brutal bg-bg-surface shadow-brutal pixel-corners">
          <h1 className="text-2xl font-display font-extrabold uppercase mb-4 text-text-primary">Project Not Found</h1>
          <p className="text-sm font-mono text-text-secondary mb-6">The requested vault does not exist or has been deleted.</p>
          <Link 
            href="/dashboard" 
            className="font-mono text-xs font-bold uppercase bg-text-primary text-bg-primary px-4 py-2 border-brutal shadow-brutal hover:bg-brand-primary hover:text-white transition-all inline-block pixel-corners"
          >
            &larr; Back to Dashboard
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
          <details className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden group">
            <summary className="p-4 bg-bg-secondary/40 border-b border-border-primary flex items-center justify-between cursor-pointer select-none">
              <div className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full bg-brand-primary" />
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-text-primary">
                  CLI Quick Setup &amp; Repository Connect Commands
                </span>
                <span className="text-[10px] font-mono text-text-muted bg-bg-primary px-1.5 py-0.5 border border-border-primary">
                  reference
                </span>
              </div>
              <span className="font-mono text-xs text-text-muted group-open:rotate-180 transition-transform">
                &#9660;
              </span>
            </summary>
            <div className="p-2 sm:p-4">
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
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">
      <div className="col-span-1 lg:col-span-2 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-base md:text-lg font-display font-extrabold uppercase tracking-tight text-text-primary">
            Environments
          </h2>
          <Link
            href={`/dashboard/projects/${project.id}/environments`}
            className="font-mono text-xs text-brand-dark hover:underline flex items-center gap-1 font-bold"
          >
            Manage ({environments?.length || 0}) &rarr;
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {environments?.map((env: any) => (
            <Link 
              key={env.id}
              href={`/dashboard/projects/${project.id}/environments/${env.id}/secrets`}
              className="border-brutal bg-bg-surface p-4 hover:bg-bg-secondary/40 shadow-brutal transition-all pixel-corners group block"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${env.protected ? 'bg-accent-orange' : 'bg-brand-primary'}`} />
                  <h3 className="font-mono font-bold capitalize text-text-primary text-sm group-hover:text-brand-primary transition-colors">
                    {env.name}
                  </h3>
                </div>
                <span className="text-[11px] font-mono font-bold bg-brand-soft text-brand-dark px-2 py-0.5 border border-brand-primary/20 uppercase">
                  {env.secretCount || 0} secrets
                </span>
              </div>
              <p className="text-[10px] text-text-muted font-mono truncate">ID: {env.id}</p>
              <div className="mt-3 pt-2.5 border-t border-border-primary flex items-center justify-between text-xs font-mono text-text-secondary group-hover:text-text-primary">
                <span>View secrets</span>
                <span className="group-hover:translate-x-1 transition-transform">&rarr;</span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <div className="col-span-1 space-y-3.5">
        <h2 className="text-base md:text-lg font-display font-extrabold uppercase tracking-tight text-text-primary">
          Project Info
        </h2>
        
        <div className="border-brutal bg-bg-surface p-4 shadow-brutal pixel-corners space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <span className="text-text-secondary font-mono uppercase">Created</span>
            <span className="font-mono font-bold text-text-primary">{new Date(project.createdAt).toLocaleDateString()}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-text-secondary font-mono uppercase">Vault Slug</span>
            <span className="font-mono text-[11px] text-text-primary font-bold bg-bg-secondary px-2 py-0.5 border border-border-primary">
              {project.slug}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-text-secondary font-mono uppercase">Vault ID</span>
            <span className="font-mono text-[11px] text-text-primary truncate max-w-[130px] bg-bg-secondary px-2 py-0.5 border border-border-primary" title={project.id}>
              {project.id}
            </span>
          </div>

          <hr className="border-border-primary" />

          <div>
            <h3 className="font-mono font-bold text-[11px] uppercase mb-1.5 text-text-primary">Quick CLI Sync</h3>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between bg-bg-primary border border-border-primary p-1.5 pixel-corners gap-2">
                <code className="text-[11px] font-mono overflow-hidden text-ellipsis whitespace-nowrap text-text-primary" title={`cloak-env link ${project.slug}`}>
                  cloak-env link {project.slug}
                </code>
                <CopyCliButton command={`cloak-env link ${project.slug}`} label="Copy" variant="compact" />
              </div>
              <div className="flex items-center justify-between bg-bg-primary border border-border-primary p-1.5 pixel-corners gap-2">
                <code className="text-[11px] font-mono overflow-hidden text-ellipsis whitespace-nowrap text-text-primary">
                  cloak-env pull
                </code>
                <CopyCliButton command="cloak-env pull" label="Copy" variant="compact" />
              </div>
              <div className="flex items-center justify-between bg-bg-primary border border-border-primary p-1.5 pixel-corners gap-2">
                <code className="text-[11px] font-mono overflow-hidden text-ellipsis whitespace-nowrap text-text-primary">
                  cloak-env push
                </code>
                <CopyCliButton command="cloak-env push" label="Copy" variant="compact" />
              </div>
              <div className="flex items-center justify-between bg-bg-primary border border-border-primary p-1.5 pixel-corners gap-2">
                <code className="text-[11px] font-mono overflow-hidden text-ellipsis whitespace-nowrap text-text-primary">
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
