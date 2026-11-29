/**
 * Dashboard main page — project grid.
 *
 * Security: This page never fetches or renders secret values.
 * The secrets table (on the project detail page) shows metadata only.
 */
import Link from "next/link";
import React from "react";
import { Plus, Terminal, ArrowUpRight, Lock } from "lucide-react";
import { getProjects, getMyPendingInvites } from "../actions";
import { PendingInvitesBanner } from "./PendingInvitesBanner";
import { CopyCliButton } from "@/components/CopyCliButton";

export default async function DashboardPage() {
  const [projects, myInvites] = await Promise.all([
    getProjects(),
    getMyPendingInvites().catch(() => []),
  ]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {myInvites.length > 0 && <PendingInvitesBanner initialInvites={myInvites} />}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--d-border)] pb-5">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[var(--d-text)]">
            Projects
          </h1>
          <p className="text-[var(--d-muted)] text-xs mt-1">
            Encrypted secret vaults isolated by project and environment.
          </p>
        </div>
        <Link
          href="/dashboard/projects/new"
          id="new-project-button"
          className="inline-flex items-center gap-2 rounded-md bg-[var(--d-accent)] text-[var(--d-accent-fg)] hover:opacity-90 font-medium text-xs px-3.5 py-2 transition-opacity shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          New Project
        </Link>
      </div>

      {/* Projects grid */}
      {projects.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {projects.map((project: any) => (
              <ProjectCard key={project.id} project={project} />
            ))}
            <NewProjectCard />
          </div>

          {/* CLI hint strip */}
          <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-md bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] flex items-center justify-center shrink-0">
                <Terminal className="w-4 h-4 text-[var(--d-accent)]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--d-text)]">
                  CLI-first decryption
                </p>
                <p className="text-[11px] text-[var(--d-muted)] truncate">
                  Secret values never render in the browser. Pull them in your shell.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <code className="text-[11px] text-[var(--d-accent)] font-mono bg-[var(--d-bg)] border border-[var(--d-border)] rounded px-2.5 py-1 select-all">
                cloak-env get KEY_NAME
              </code>
              <CopyCliButton command="cloak-env get KEY_NAME" label="Copy" variant="compact" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ProjectCard({ project }: { project: any }) {
  const totalSecrets = project.environments?.reduce(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (sum: number, e: any) => sum + (e.secretCount || 0),
    0
  ) ?? 0;

  return (
    <Link
      href={`/dashboard/projects/${project.id}`}
      id={`project-card-${project.id}`}
      className="group rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] hover:border-[var(--d-border-strong)] p-5 transition-colors flex flex-col justify-between gap-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-md bg-[var(--d-elevated)] border border-[var(--d-border)] flex items-center justify-center font-mono font-semibold text-xs text-[var(--d-accent)] shrink-0">
            {project.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--d-text)] tracking-tight truncate group-hover:text-[var(--d-accent)] transition-colors">
              {project.name}
            </h3>
            <p className="text-[11px] text-[var(--d-muted)] font-mono truncate">
              {project.slug}
            </p>
          </div>
        </div>
        <ArrowUpRight className="w-4 h-4 text-[var(--d-muted)] group-hover:text-[var(--d-text)] transition-colors shrink-0" />
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-[var(--d-border)] text-[11px] font-mono text-[var(--d-muted)]">
        <span>{project.environments?.length ?? 0} environments</span>
        <span className="text-[var(--d-text)] tabular-nums">
          {totalSecrets} {totalSecrets === 1 ? 'secret' : 'secrets'}
        </span>
      </div>
    </Link>
  );
}

function NewProjectCard() {
  return (
    <Link
      href="/dashboard/projects/new"
      id="new-project-card"
      className="rounded-lg border border-dashed border-[var(--d-border)] hover:border-[var(--d-accent-border)] bg-transparent hover:bg-[var(--d-accent-soft)] p-5 flex flex-col items-center justify-center text-center transition-colors group min-h-[132px]"
    >
      <div className="w-8 h-8 rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] flex items-center justify-center mb-2.5 text-[var(--d-muted)] group-hover:text-[var(--d-accent)] group-hover:border-[var(--d-accent-border)] transition-colors">
        <Plus className="w-4 h-4" />
      </div>
      <span className="text-xs font-medium text-[var(--d-text)]">
        New project
      </span>
      <span className="text-[11px] text-[var(--d-muted)] font-mono mt-0.5">
        or run <code className="text-[var(--d-accent)]">cloak-env init</code>
      </span>
    </Link>
  );
}

function EmptyState() {
  return (
    <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] px-6 py-12 text-center">
      <div className="w-10 h-10 rounded-md bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] flex items-center justify-center mx-auto mb-3">
        <Lock className="w-4 h-4 text-[var(--d-accent)]" />
      </div>
      <h2 className="text-base font-semibold text-[var(--d-text)]">
        No vaults initialized
      </h2>
      <p className="text-xs text-[var(--d-muted)] mt-1 mb-5 max-w-md mx-auto leading-relaxed">
        Projects store your encrypted environments and service tokens. Create one here or initialize from your terminal.
      </p>
      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        <Link
          href="/dashboard/projects/new"
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--d-accent)] text-[var(--d-accent-fg)] hover:opacity-90 font-medium text-xs px-4 py-2 transition-opacity"
        >
          <Plus className="w-3.5 h-3.5" />
          Create vault
        </Link>
        <code className="text-xs text-[var(--d-muted)] font-mono bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2">
          $ cloak-env init
        </code>
      </div>
    </div>
  );
}
