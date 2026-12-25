"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plug } from "lucide-react";
import { CopyCliButton } from "./CopyCliButton";

interface ProjectNavProps {
  project: {
    id: string;
    name: string;
    slug: string;
  };
  counts?: {
    environments?: number;
    members?: number;
    integrations?: number;
  };
}

export function ProjectNav({ project, counts }: ProjectNavProps) {
  const pathname = usePathname();
  const projectId = project.id;

  // Determine active tab
  const isOverview =
    pathname === `/dashboard/projects/${projectId}` ||
    (pathname.includes(`/dashboard/projects/${projectId}/environments/`) && pathname.includes("/secrets"));

  const isEnvironments =
    pathname === `/dashboard/projects/${projectId}/environments`;

  const isMembers =
    pathname.includes(`/dashboard/projects/${projectId}/settings/members`);

  const isTokens =
    pathname.includes(`/dashboard/projects/${projectId}/settings/tokens`);

  const isAudit =
    pathname.includes(`/dashboard/projects/${projectId}/audit`);

  const isSettings =
    pathname === `/dashboard/projects/${projectId}/settings`;

  const tabs = [
    {
      label: "Overview & Secrets",
      href: `/dashboard/projects/${projectId}`,
      active: isOverview,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
    },
    {
      label: "Environments",
      href: `/dashboard/projects/${projectId}/environments`,
      active: isEnvironments,
      badge: counts?.environments,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
        </svg>
      ),
    },
    {
      label: "Members & Access",
      href: `/dashboard/projects/${projectId}/settings/members`,
      active: isMembers,
      badge: counts?.members,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      label: "Service Tokens",
      href: `/dashboard/projects/${projectId}/settings/tokens`,
      active: isTokens,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
        </svg>
      ),
    },
    {
      label: "Integrations",
      href: `/dashboard/projects/${projectId}/settings/integrations`,
      active: pathname === `/dashboard/projects/${projectId}/settings/integrations`,
      badge: counts?.integrations,
      icon: <Plug className="w-4 h-4" aria-hidden="true" />,
    },
    {
      label: "Audit Trail",
      href: `/dashboard/projects/${projectId}/audit`,
      active: isAudit,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
      ),
    },
    {
      label: "Settings",
      href: `/dashboard/projects/${projectId}/settings`,
      active: isSettings,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Meta Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/dashboard"
            className="w-8 h-8 rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] hover:bg-[var(--d-elevated)] hover:border-[var(--d-border-strong)] flex items-center justify-center transition-colors text-[var(--d-muted)] hover:text-[var(--d-text)] shrink-0"
            title="Back to Projects"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-semibold tracking-tight text-[var(--d-text)] truncate">
              {project.name}
            </h1>
            <div className="flex items-center gap-2 mt-0.5 font-mono text-[11px] text-[var(--d-muted)]">
              <span>{project.slug}</span>
              <span className="hidden sm:inline opacity-40">/</span>
              <span className="hidden sm:inline truncate max-w-[200px]" title={project.id}>
                {project.id}
              </span>
            </div>
          </div>
        </div>

        {/* Quick CLI copy widget */}
        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <code className="text-[11px] text-[var(--d-muted)] font-mono bg-[var(--d-surface)] border border-[var(--d-border)] rounded px-2.5 py-1 select-all hidden lg:block">
            cloak-env init --project {project.slug}
          </code>
          <CopyCliButton command={`cloak-env init --project ${project.slug}`} label="Copy CLI" variant="compact" />
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="border-b border-[var(--d-border)] flex items-center gap-1 overflow-x-auto select-none no-scrollbar">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={`text-xs font-medium px-3 py-2.5 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer border-b-2 -mb-[1px] ${
              tab.active
                ? "border-b-[var(--d-accent)] text-[var(--d-text)]"
                : "border-b-transparent text-[var(--d-muted)] hover:text-[var(--d-text)]"
            }`}
          >
            <span className={tab.active ? "text-[var(--d-accent)]" : "text-[var(--d-muted)]"}>
              {tab.icon}
            </span>
            <span>{tab.label}</span>
            {typeof tab.badge === "number" && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--d-elevated)] text-[var(--d-muted)] border border-[var(--d-border)] tabular-nums">
                {tab.badge}
              </span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}

export default ProjectNav;
