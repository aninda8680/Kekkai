'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Command } from 'cmdk';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function CommandPalette({ projects }: { projects: any[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname() || '';
  const projectMatch = pathname.match(/^\/dashboard\/projects\/([^/]+)/);
  const currentProjectId = projectMatch && projectMatch[1] !== 'new' ? projectMatch[1] : null;

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex pt-[18vh] justify-center px-4 backdrop-blur-xs" onClick={() => setOpen(false)}>
      <div 
        className="w-full max-w-xl rounded-lg border border-[var(--d-border-strong)] bg-[var(--d-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[460px]"
        onClick={e => e.stopPropagation()}
      >
        <Command label="Command Menu" className="flex flex-col w-full h-full bg-transparent text-[var(--d-text)]" shouldFilter={true}>
          <div className="flex items-center px-4 border-b border-[var(--d-border)] bg-[var(--d-bg)]">
            <svg className="w-4 h-4 text-[var(--d-muted)] mr-2.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <Command.Input 
              placeholder="Type a command or search vaults..." 
              className="w-full bg-transparent py-3.5 outline-none text-[var(--d-text)] placeholder-[var(--d-muted)] font-mono text-xs" 
              autoFocus
            />
            <button className="px-2 py-0.5 bg-[var(--d-elevated)] text-[var(--d-muted)] text-[10px] font-mono border border-[var(--d-border)] rounded ml-2 cursor-pointer" onClick={() => setOpen(false)}>
              ESC
            </button>
          </div>

          <Command.List className="overflow-y-auto p-2">
            <Command.Empty className="py-8 text-center text-xs font-mono text-[var(--d-muted)]">
              No matching commands or vaults found.
            </Command.Empty>
            
            <Command.Group heading="Navigation" className="px-2 py-1 text-[10px] font-mono uppercase text-[var(--d-muted)] mb-1">
              <Command.Item 
                onSelect={() => { router.push('/dashboard'); setOpen(false); }}
                className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center mb-0.5 rounded-md transition-colors"
              >
                Projects
              </Command.Item>
              <Command.Item 
                onSelect={() => { router.push('/dashboard/audit'); setOpen(false); }}
                className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center mb-0.5 rounded-md transition-colors"
              >
                Audit Logs
              </Command.Item>
              <Command.Item 
                onSelect={() => { router.push('/dashboard/settings'); setOpen(false); }}
                className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center mb-0.5 rounded-md transition-colors"
              >
                Profile &amp; Settings
              </Command.Item>
            </Command.Group>

            {currentProjectId && (
              <Command.Group heading="Current Vault" className="px-2 py-1 text-[10px] font-mono uppercase text-[var(--d-muted)] mb-1">
                <Command.Item
                  onSelect={() => { router.push(`/dashboard/projects/${currentProjectId}/settings/integrations`); setOpen(false); }}
                  className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center mb-0.5 rounded-md transition-colors"
                >
                  Cloud Integrations (Vercel / Render)
                </Command.Item>
                <Command.Item
                  onSelect={() => { router.push(`/dashboard/projects/${currentProjectId}/environments`); setOpen(false); }}
                  className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center mb-0.5 rounded-md transition-colors"
                >
                  Vault Environments
                </Command.Item>
                <Command.Item
                  onSelect={() => { router.push(`/dashboard/projects/${currentProjectId}/settings/tokens`); setOpen(false); }}
                  className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center mb-0.5 rounded-md transition-colors"
                >
                  Service Tokens
                </Command.Item>
                <Command.Item
                  onSelect={() => { router.push(`/dashboard/projects/${currentProjectId}/audit`); setOpen(false); }}
                  className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center mb-0.5 rounded-md transition-colors"
                >
                  Vault Audit Trail
                </Command.Item>
              </Command.Group>
            )}

            {projects && projects.length > 0 && (
              <Command.Group heading="Projects" className="px-2 py-1 text-[10px] font-mono uppercase text-[var(--d-muted)] mb-1">
                {projects.map((p) => (
                  <Command.Item 
                    key={p.id}
                    onSelect={() => { router.push(`/dashboard/projects/${p.id}`); setOpen(false); }}
                    className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center mb-0.5 rounded-md transition-colors"
                  >
                    <div className="w-4 h-4 rounded bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] mr-2.5 flex items-center justify-center text-[9px] font-semibold text-[var(--d-accent)]">
                      {p.name.charAt(0).toUpperCase()}
                    </div>
                    {p.name}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            
            <Command.Group heading="Actions" className="px-2 py-1 text-[10px] font-mono uppercase text-[var(--d-muted)]">
              <Command.Item 
                onSelect={() => { router.push('/dashboard/projects/new'); setOpen(false); }}
                className="px-3 py-2 text-xs font-mono text-[var(--d-text)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] cursor-pointer flex items-center rounded-md transition-colors"
              >
                + New Project
              </Command.Item>
            </Command.Group>

          </Command.List>
        </Command>
      </div>
    </div>
  );
}
