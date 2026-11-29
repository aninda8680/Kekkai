'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FolderKanban, ScrollText, Terminal, Settings } from 'lucide-react';

export function SidebarNav() {
  const pathname = usePathname() || '';

  const isProjectsActive =
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/projects');

  const isAuditActive = pathname.startsWith('/dashboard/audit');
  const isCliActive = pathname.startsWith('/dashboard/cli');
  const isSettingsActive =
    pathname.startsWith('/dashboard/settings') ||
    pathname.startsWith('/dashboard/profile');

  return (
    <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
      <NavItem
        href="/dashboard"
        icon={<FolderKanban className="w-4 h-4" />}
        label="Projects"
        active={isProjectsActive}
      />
      <NavItem
        href="/dashboard/audit"
        icon={<ScrollText className="w-4 h-4" />}
        label="Audit Logs"
        active={isAuditActive}
      />
      <NavItem
        href="/dashboard/cli"
        icon={<Terminal className="w-4 h-4" />}
        label="CLI & Vault"
        active={isCliActive}
      />
      <NavItem
        href="/dashboard/settings"
        icon={<Settings className="w-4 h-4" />}
        label="Settings"
        active={isSettingsActive}
      />
    </nav>
  );
}

function NavItem({
  href,
  icon,
  label,
  active,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-md transition-colors ${
        active
          ? 'bg-[var(--d-accent-soft)] text-[var(--d-text)] border border-[var(--d-accent-border)]'
          : 'text-[var(--d-muted)] hover:bg-[var(--d-elevated)] hover:text-[var(--d-text)] border border-transparent'
      }`}
    >
      <span className={active ? 'text-[var(--d-accent)]' : 'text-[var(--d-muted)]'}>{icon}</span>
      <span>{label}</span>
    </Link>
  );
}
