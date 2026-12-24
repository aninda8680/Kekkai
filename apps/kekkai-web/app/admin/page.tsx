import type { UserItem } from './users/UsersClient';
import Link from 'next/link';
import { getAdminStats, getAdminSystemInfo, getAdminUsers } from '../actions';
import { Users, FolderGit2, Key, ShieldCheck, Activity, ArrowRight, ShieldAlert } from 'lucide-react';

export default async function AdminOverviewPage() {
  const [statsData, systemData, usersData] = await Promise.all([
    getAdminStats().catch(() => null),
    getAdminSystemInfo().catch(() => null),
    getAdminUsers('', 1, 5).catch(() => null),
  ]);

  const stats = statsData?.stats || {
    totalUsers: 0,
    totalSuperadmins: 0,
    totalProjects: 0,
    totalEnvironments: 0,
    totalSecrets: 0,
    totalAuditEvents: 0,
  };

  const system = systemData?.system || {
    databaseStatus: 'unknown',
    activeKekVersion: 'v1',
    nodeVersion: process.version,
    uptimeSeconds: 0,
  };

  const recentUsers: UserItem[] = usersData?.users || [];

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div>
        <div className="flex items-center gap-2 font-mono text-xs text-violet-400 font-semibold uppercase tracking-wider mb-2">
          <ShieldAlert className="w-4 h-4" />
          <span>System Authority</span>
        </div>
        <h1 className="text-2xl md:text-3xl font-medium tracking-tight text-[#EDEDED]">
          Superadmin Control Center
        </h1>
        <p className="mt-1 text-sm text-[#8A8A8F]">
          Platform-level governance, role assignments, global telemetry, and security oversight.
        </p>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="p-4 rounded border border-white/[.08] bg-[#0d0d0e]">
          <div className="flex items-center justify-between text-[#8A8A8F] mb-2">
            <span className="text-xs font-mono uppercase">Total Users</span>
            <Users className="w-4 h-4 text-violet-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#EDEDED]">{stats.totalUsers}</div>
          <div className="text-[10px] font-mono text-violet-400 mt-1">
            {stats.totalSuperadmins} Superadmin{stats.totalSuperadmins === 1 ? '' : 's'}
          </div>
        </div>

        <div className="p-4 rounded border border-white/[.08] bg-[#0d0d0e]">
          <div className="flex items-center justify-between text-[#8A8A8F] mb-2">
            <span className="text-xs font-mono uppercase">Vaults</span>
            <FolderGit2 className="w-4 h-4 text-[#7CFFB2]" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#EDEDED]">{stats.totalProjects}</div>
          <div className="text-[10px] font-mono text-[#8A8A8F] mt-1">
            {stats.totalEnvironments} Environments
          </div>
        </div>

        <div className="p-4 rounded border border-white/[.08] bg-[#0d0d0e]">
          <div className="flex items-center justify-between text-[#8A8A8F] mb-2">
            <span className="text-xs font-mono uppercase">Secrets</span>
            <Key className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#EDEDED]">{stats.totalSecrets}</div>
          <div className="text-[10px] font-mono text-[#7CFFB2] mt-1">AES-256-GCM at rest</div>
        </div>

        <div className="p-4 rounded border border-white/[.08] bg-[#0d0d0e]">
          <div className="flex items-center justify-between text-[#8A8A8F] mb-2">
            <span className="text-xs font-mono uppercase">Audit Events</span>
            <ShieldCheck className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#EDEDED]">{stats.totalAuditEvents}</div>
          <div className="text-[10px] font-mono text-sky-400 mt-1">HMAC-chained</div>
        </div>

        <div className="p-4 rounded border border-white/[.08] bg-[#0d0d0e]">
          <div className="flex items-center justify-between text-[#8A8A8F] mb-2">
            <span className="text-xs font-mono uppercase">Database</span>
            <Activity className="w-4 h-4 text-[#7CFFB2]" />
          </div>
          <div className="text-lg font-bold font-mono text-[#7CFFB2] uppercase">
            {system.databaseStatus}
          </div>
          <div className="text-[10px] font-mono text-[#8A8A8F] mt-1">PostgreSQL pool</div>
        </div>

        <div className="p-4 rounded border border-white/[.08] bg-[#0d0d0e]">
          <div className="flex items-center justify-between text-[#8A8A8F] mb-2">
            <span className="text-xs font-mono uppercase">Active KEK</span>
            <span className="h-2 w-2 rounded-full bg-[#7CFFB2]" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#EDEDED]">{system.activeKekVersion}</div>
          <div className="text-[10px] font-mono text-[#8A8A8F] mt-1">AES Key Wrap</div>
        </div>
      </div>

      {/* Main Sections Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Users List */}
        <div className="lg:col-span-2 rounded border border-white/[.08] bg-[#0d0d0e] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-medium text-[#EDEDED]">Recent Users</h2>
              <p className="text-xs text-[#8A8A8F] mt-0.5">Quick view of registered accounts and privilege levels.</p>
            </div>
            <Link
              href="/admin/users"
              className="text-xs font-mono text-violet-400 hover:text-violet-300 flex items-center gap-1"
            >
              <span>Manage all users</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="border border-white/[.08] rounded overflow-hidden">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-white/[.03] text-[#8A8A8F] border-b border-white/[.08]">
                <tr>
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[.06]">
                {recentUsers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-[#8A8A8F]">
                      No users registered yet.
                    </td>
                  </tr>
                ) : (
                  recentUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-white/[.02]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#EDEDED]">@{u.username || 'unknown'}</div>
                        <div className="text-[11px] text-[#8A8A8F]">{u.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                            u.role === 'SUPERADMIN'
                              ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                              : 'bg-white/[.06] text-[#8A8A8F] border border-white/[.1]'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {u.isLocked ? (
                          <span className="text-red-400 font-semibold text-[11px]">Locked</span>
                        ) : (
                          <span className="text-[#7CFFB2] text-[11px]">Active</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#8A8A8F] text-[11px]">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Superadmin Navigation Actions */}
        <div className="space-y-4">
          <div className="rounded border border-white/[.08] bg-[#0d0d0e] p-6 space-y-4">
            <h2 className="text-base font-medium text-[#EDEDED]">Admin Shortcuts</h2>
            <div className="space-y-2 font-mono text-xs">
              <Link
                href="/admin/users"
                className="block p-3 rounded border border-white/[.06] bg-white/[.02] hover:bg-white/[.05] transition-colors"
              >
                <div className="font-semibold text-violet-300 flex items-center justify-between">
                  <span>User Directory & Roles</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <div className="text-[11px] text-[#8A8A8F] mt-1">
                  Promote or demote users, lock compromised accounts.
                </div>
              </Link>

              <Link
                href="/admin/projects"
                className="block p-3 rounded border border-white/[.06] bg-white/[.02] hover:bg-white/[.05] transition-colors"
              >
                <div className="font-semibold text-[#7CFFB2] flex items-center justify-between">
                  <span>Global Projects</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <div className="text-[11px] text-[#8A8A8F] mt-1">
                  Inspect all vaults across organizations and owners.
                </div>
              </Link>

              <Link
                href="/admin/audit"
                className="block p-3 rounded border border-white/[.06] bg-white/[.02] hover:bg-white/[.05] transition-colors"
              >
                <div className="font-semibold text-sky-400 flex items-center justify-between">
                  <span>Platform Audit Ledger</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <div className="text-[11px] text-[#8A8A8F] mt-1">
                  Verify cryptographic HMAC-SHA256 hash chains.
                </div>
              </Link>

              <Link
                href="/admin/system"
                className="block p-3 rounded border border-white/[.06] bg-white/[.02] hover:bg-white/[.05] transition-colors"
              >
                <div className="font-semibold text-emerald-400 flex items-center justify-between">
                  <span>Server Telemetry</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <div className="text-[11px] text-[#8A8A8F] mt-1">
                  Uptime, memory, database latency, and KEK key ring.
                </div>
              </Link>
            </div>
          </div>

          <div className="rounded border border-violet-500/20 bg-violet-950/20 p-5 font-mono text-xs">
            <div className="flex items-center gap-2 text-violet-300 font-semibold mb-2">
              <ShieldAlert className="w-4 h-4" />
              <span>SUPERADMIN ACCESS ONLY</span>
            </div>
            <p className="text-[#8A8A8F] text-[11px] leading-relaxed">
              Standard users cannot view or invoke this administration console. All mutations executed here are tamper-evident.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
