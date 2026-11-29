import React from 'react';
import Link from 'next/link';
import {
  getProject,
  getProjectMembers,
  getProjectInvites,
  getEnvironments,
  getCurrentUser,
} from '@/app/actions';
import { MembersClient } from './MembersClient';

export default async function ProjectMembersSettingsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  const [project, members, invites, environments, user] = await Promise.all([
    getProject(projectId),
    getProjectMembers(projectId).catch(() => []),
    getProjectInvites(projectId).catch(() => []),
    getEnvironments(projectId).catch(() => []),
    getCurrentUser().catch(() => null),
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--d-border)]">
        <div>
          <h2 className="text-sm font-semibold text-[var(--d-text)]">
            Members &amp; Access Control
          </h2>
          <p className="text-[var(--d-muted)] text-xs mt-0.5">
            Manage vault collaborators, pending email invitations, and per-environment permissions.
          </p>
        </div>
      </div>

      <MembersClient
        projectId={projectId}
        initialMembers={Array.isArray(members) ? members : []}
        initialInvites={Array.isArray(invites) ? invites : []}
        environments={Array.isArray(environments) ? environments : []}
        currentUser={user}
      />
    </div>
  );
}
