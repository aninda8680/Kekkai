'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Users, FolderGit2, ShieldAlert, Cpu } from 'lucide-react';

const navItems = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/admin/users', label: 'User Directory', icon: Users, exact: false },
  { href: '/admin/projects', label: 'All Projects', icon: FolderGit2, exact: false },
  { href: '/admin/audit', label: 'System Audit', icon: ShieldAlert, exact: false },
  { href: '/admin/system', label: 'System Health', icon: Cpu, exact: false },
];

export function AdminSidebarNav() {
  const pathname = usePathname();

  return (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
      <div className="px-3 mb-2 font-mono text-[10px] uppercase tracking-wider text-violet-400 font-semibold">
        Platform Governance
      </div>
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center gap-3 px-3 py-2 rounded text-xs font-mono transition-colors ${
              isActive
                ? 'bg-violet-500/15 text-violet-300 border border-violet-500/30'
                : 'text-[#8A8A8F] hover:text-[#EDEDED] hover:bg-white/[.04]'
            }`}
          >
            <Icon className={`w-4 h-4 ${isActive ? 'text-violet-400' : 'text-[#8A8A8F]'}`} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
