import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser, logout } from '../actions';
import { AdminSidebarNav } from './AdminSidebarNav';
import { Shield, LogOut } from 'lucide-react';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser().catch(() => null);

  if (!user) {
    redirect('/login?returnTo=/admin');
  }

  // Strict RBAC: Only SUPERADMIN role is permitted to enter the admin website
  if (user.role !== 'SUPERADMIN') {
    redirect('/dashboard');
  }

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#0A0A0B] text-[#EDEDED] flex font-sans">
      {/* Sidebar */}
      <aside className="w-64 h-full border-r border-white/[.08] bg-[#0d0d0e] flex flex-col shrink-0 select-none">
        {/* Brand & Superadmin Badge */}
        <div className="h-16 px-5 border-b border-white/[.08] flex items-center justify-between shrink-0">
          <Link href="/admin" className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded bg-violet-600 flex items-center justify-center text-white">
              <Shield className="w-3.5 h-3.5" />
            </div>
            <div>
              <span className="font-mono font-bold text-sm tracking-tight block">CLOAK</span>
              <span className="font-mono text-[9px] text-violet-400 font-semibold uppercase tracking-wider block">
                Superadmin
              </span>
            </div>
          </Link>
          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-violet-500/20 text-violet-300 border border-violet-500/40">
            ROOT
          </span>
        </div>

        {/* Navigation Items */}
        <AdminSidebarNav />

        {/* Security Warning Notice */}
        <div className="mx-3 mb-3 p-3 bg-violet-950/30 border border-violet-500/20 rounded font-mono text-[10px] text-violet-300/80 leading-relaxed shrink-0">
          <div className="flex items-center gap-1.5 font-bold text-violet-300 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
            ADMIN PRIVILEGES
          </div>
          System-wide governance mode. Role changes and account locks are logged to the immutable audit ledger.
        </div>

        {/* Superadmin User Footer */}
        <div className="p-3 border-t border-white/[.08] shrink-0 flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 rounded bg-white/[.03] border border-white/[.06]">
            <div className="w-6 h-6 rounded bg-violet-500/20 text-violet-300 border border-violet-500/40 flex items-center justify-center text-[10px] font-mono font-bold shrink-0">
              {(user.username || user.email || 'A').substring(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-mono font-bold text-[#EDEDED] truncate">
                @{user.username || user.email.split('@')[0]}
              </p>
              <p className="text-[9px] font-mono text-violet-400 truncate font-semibold">
                SUPERADMIN
              </p>
            </div>
          </div>

          <form action={logout}>
            <button
              type="submit"
              className="p-2 rounded bg-white/[.03] hover:bg-red-500/10 hover:border-red-500/30 border border-white/[.06] transition-colors text-[#8A8A8F] hover:text-red-400 cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 h-full overflow-y-auto bg-[#0A0A0B]">
        <div className="min-h-full p-6 md:p-8 max-w-7xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
