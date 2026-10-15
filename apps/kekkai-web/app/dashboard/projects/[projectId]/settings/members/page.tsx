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
        <div className="inline-block p-8 border-brutal bg-bg-surface shadow-brutal pixel-corners">
          <h1 className="text-2xl font-display font-extrabold uppercase mb-4 text-text-primary">
            Project Not Found
          </h1>
          <p className="text-sm font-mono text-text-secondary mb-6">
            The requested vault does not exist or has been deleted.
          </p>
          <Link
            href="/dashboard"
            className="font-mono text-xs font-bold uppercase bg-text-primary text-bg-primary px-4 py-2 border-brutal shadow-brutal hover:bg-brand-primary hover:text-white transition-all inline-block"
          >
            &larr; Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4 md:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 md:pb-4 border-b border-border-primary">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="font-mono text-[10px] font-bold text-brand-dark bg-brand-soft px-2 py-0.5 border border-brand-primary/20 uppercase">
              TEAM // ACCESS CONTROL
            </span>
          </div>
          <h1 className="text-xl md:text-2xl lg:text-3xl font-display font-extrabold uppercase tracking-tight text-text-primary">
            Members & Invites
          </h1>
          <p className="text-text-secondary text-xs sm:text-sm font-sans mt-0.5">
            Manage vault collaborators, pending email invitations, and per-environment permissions.
          </p>
        </div>

        <Link
          href={`/dashboard/projects/${projectId}`}
          className="font-mono text-xs font-bold uppercase px-3.5 py-2 border-brutal bg-bg-surface hover:bg-bg-secondary text-text-primary shadow-brutal transition-all pixel-corners self-start sm:self-auto flex items-center gap-2"
        >
          <span>&larr;</span>
          <span>Project Overview</span>
        </Link>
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
