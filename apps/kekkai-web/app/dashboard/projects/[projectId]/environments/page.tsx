import React from "react";
import Link from "next/link";
import { getProject, getEnvironments } from "@/app/actions";
import { EnvironmentsClient } from "./EnvironmentsClient";

export default async function ProjectEnvironmentsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const [project, environments] = await Promise.all([
    getProject(projectId),
    getEnvironments(projectId).catch(() => []),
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
    <div className="space-y-4">
      <EnvironmentsClient
        projectId={projectId}
        initialEnvironments={Array.isArray(environments) ? environments : []}
      />
    </div>
  );
}
