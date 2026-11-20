import React from "react";
import Link from "next/link";
import { getProject, getEnvironments, getProjectMembers } from "@/app/actions";
import { ProjectNav } from "@/components/ProjectNav";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const [project, environments, members] = await Promise.all([
    getProject(projectId),
    getEnvironments(projectId).catch(() => []),
    getProjectMembers(projectId).catch(() => []),
  ]);

  if (!project) {
    return (
      <div className="max-w-4xl mx-auto py-20 text-center">
        <div className="inline-block p-8 border-brutal bg-bg-surface shadow-brutal pixel-corners">
          <h1 className="text-2xl font-display font-extrabold uppercase mb-4 text-text-primary">
            Project Not Found
          </h1>
          <p className="text-sm font-mono text-text-secondary mb-6">
            The requested vault does not exist or has been deleted.
          </p>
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

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <ProjectNav
        project={project}
        counts={{
          environments: Array.isArray(environments) ? environments.length : 0,
          members: Array.isArray(members) ? members.length : 0,
        }}
      />
      <div>{children}</div>
    </div>
  );
}
