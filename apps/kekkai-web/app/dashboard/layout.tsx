/**
 * Dashboard layout — upgraded with:
 * - Full sidebar navigation (Projects, Audit Logs, Settings)
 * - Logout action
 * - Keyboard shortcut hint (Cmd+K)
 *
 * Security note: This layout never imports or renders a /reveal endpoint client.
 * The frontend API client (actions.ts) has no method that calls /reveal — enforced
 * by construction, not by hiding a button.
 */
import Link from "next/link";
import React from "react";
import { redirect } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";
import { logout, getProjects, getCurrentUser } from "../actions";
import { CommandPalette } from "../../components/CommandPalette";
import { SidebarNav } from "./SidebarNav";
import { ThemeToggle } from "../../components/ThemeToggle";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [projects, user] = await Promise.all([
    getProjects().catch(() => []),
    getCurrentUser().catch(() => null),
  ]);

  if (user?.role === 'SUPERADMIN') {
    redirect('/admin');
  }

  const initials = (user?.username || user?.email || 'U').substring(0, 2).toUpperCase();
  const handle = user?.username || user?.email?.split('@')[0] || 'developer';

  return (
    <div className="fixed inset-0 overflow-hidden bg-[var(--d-bg)] text-[var(--d-text)] flex font-sans selection:bg-[#7CFFB2] selection:text-[#0A0A0B]">
      {/* Sidebar */}
      <aside className="w-60 lg:w-64 h-full border-r border-[var(--d-border)] bg-[var(--d-surface)] hidden md:flex flex-col shrink-0 select-none">
        {/* Brand */}
        <div className="h-14 px-5 border-b border-[var(--d-border)] flex items-center justify-between shrink-0">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="h-2.5 w-2.5 rounded-xs bg-[var(--d-accent)] transition-transform group-hover:scale-110" />
            <span className="font-sans font-semibold text-sm tracking-tight text-[var(--d-text)]">
              cloak
            </span>
          </Link>
          <span className="font-mono text-[10px] text-[var(--d-muted)] border border-[var(--d-border)] rounded px-1.5 py-0.5">
            vault
          </span>
        </div>

        {/* Dynamic Navigation */}
        <SidebarNav />

        {/* CLI-First Note */}
        <div className="mx-3 mb-3 rounded-md border border-[var(--d-border)] bg-[var(--d-elevated)] p-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--d-text)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--d-accent)] shrink-0" />
            <span>Zero web decryption</span>
          </div>
          <p className="mt-1 text-[11px] text-[var(--d-muted)] leading-relaxed">
            Secrets decrypt locally in your shell.
          </p>
          <code className="mt-2 block rounded border border-[var(--d-border)] bg-[var(--d-bg)] px-2 py-1 font-mono text-[10px] text-[var(--d-accent)] truncate">
            $ cloak-env get KEY_NAME
          </code>
        </div>

        {/* User footer */}
        <div className="p-3 border-t border-[var(--d-border)] shrink-0 flex items-center gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 rounded-md bg-[var(--d-elevated)] border border-[var(--d-border)]">
            <div className="w-6 h-6 rounded border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] flex items-center justify-center text-[10px] font-semibold shrink-0 font-mono text-[var(--d-accent)]">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-[var(--d-text)] truncate">
                @{handle}
              </p>
              <p className="text-[10px] text-[var(--d-muted)] font-mono truncate">
                Developer
              </p>
            </div>
          </div>
          <form action={logout}>
            <button
              type="submit"
              className="p-2 rounded-md bg-[var(--d-elevated)] hover:bg-red-500/10 hover:border-red-500/30 border border-[var(--d-border)] transition-colors text-[var(--d-muted)] hover:text-red-400 cursor-pointer"
              title="Sign out"
              id="logout-button"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </aside>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-14 border-b border-[var(--d-border)] bg-[var(--d-bg)]/80 backdrop-blur-md px-4 sm:px-6 md:px-8 flex items-center justify-between shrink-0 z-20">
          <div className="flex items-center gap-2.5 font-mono text-xs">
            <Link href="/dashboard" className="text-[var(--d-text)] font-medium hover:text-[var(--d-accent)] transition-colors">
              console
            </Link>
            <span className="text-[var(--d-muted)] hidden sm:inline">/</span>
            <span className="text-[var(--d-muted)] hidden sm:inline">vault</span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex md:hidden items-center gap-1 text-xs">
              <Link href="/dashboard" className="px-2 py-1 text-[var(--d-muted)] hover:text-[var(--d-text)]">Projects</Link>
              <Link href="/dashboard/audit" className="px-2 py-1 text-[var(--d-muted)] hover:text-[var(--d-text)]">Audit</Link>
              <Link href="/dashboard/settings" className="px-2 py-1 text-[var(--d-muted)] hover:text-[var(--d-text)]">Settings</Link>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1 rounded border border-[var(--d-border)] bg-[var(--d-elevated)] px-2 py-1 font-mono text-[10px] text-[var(--d-muted)]">
              ⌘K
            </span>
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 md:px-8 relative">
          {children}
        </main>
      </div>

      <CommandPalette projects={projects} />
    </div>
  );
}
