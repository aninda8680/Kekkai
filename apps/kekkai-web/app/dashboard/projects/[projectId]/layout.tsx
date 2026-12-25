import React from "react";
import Link from "next/link";
import { getProject, getEnvironments, getProjectMembers, getIntegrations } from "@/app/actions";
import { ProjectNav } from "@/components/ProjectNav";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const [project, environments, members, integrations] = await Promise.all([
    getProject(projectId),
    getEnvironments(projectId).catch(() => []),
    getProjectMembers(projectId).catch(() => []),
    getIntegrations(projectId).catch(() => null),
  ]);

  if (!project) {
    return (
      <div className="max-w-4xl mx-auto py-20 text-center">
        <div className="inline-block p-8 rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)]">
          <h1 className="text-lg font-semibold mb-2 text-[var(--d-text)]">
            Project not found
          </h1>
          <p className="text-xs text-[var(--d-muted)] mb-5">
            The requested vault does not exist or has been deleted.
          </p>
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

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <ProjectNav
        project={project}
        counts={{
          environments: Array.isArray(environments) ? environments.length : 0,
          members: Array.isArray(members) ? members.length : 0,
          integrations: Array.isArray(integrations) ? integrations.length : undefined,
        }}
      />
      <div>{children}</div>
    </div>
  );
}
