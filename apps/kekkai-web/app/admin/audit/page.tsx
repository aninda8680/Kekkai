import { getAdminAuditLogs } from '../../actions';
import { ShieldAlert, CheckCircle, AlertTriangle } from 'lucide-react';

interface AdminAuditLog {
  id: string;
  createdAt: string;
  action: string;
  actorRef: string | null;
  userId: string | null;
  resourceType: string | null;
  resourceKey: string | null;
  ipAddress: string | null;
  rowHash: string | null;
}

export default async function AdminAuditPage() {
  const data = await getAdminAuditLogs(1, 50).catch(() => null);
  const logs: AdminAuditLog[] = data?.logs || [];

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 font-mono text-xs text-violet-400 font-semibold uppercase tracking-wider mb-2">
          <ShieldAlert className="w-4 h-4" />
          <span>Security Ledger</span>
        </div>
        <h1 className="text-2xl font-medium tracking-tight text-[#EDEDED]">
          Global Cryptographic Audit Stream
        </h1>
        <p className="mt-1 text-sm text-[#8A8A8F]">
          Immutable ledger of every authentication, privilege mutation, and secret reveal across all tenants.
        </p>
      </div>

      <div className="border border-white/[.08] rounded overflow-hidden bg-[#0d0d0e]">
        <table className="w-full text-left font-mono text-xs">
          <thead className="bg-white/[.03] text-[#8A8A8F] border-b border-white/[.08]">
            <tr>
              <th className="py-3 px-4">Timestamp</th>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Actor</th>
              <th className="py-3 px-4">Resource</th>
              <th className="py-3 px-4">IP Address</th>
              <th className="py-3 px-4 text-right">Integrity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[.06]">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#8A8A8F]">
                  No audit log events recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const hasHash = Boolean(log.rowHash);

                return (
                  <tr key={log.id} className="hover:bg-white/[.02]">
                    <td className="py-3 px-4 text-[#8A8A8F] whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-[#EDEDED] px-1.5 py-0.5 rounded bg-white/[.05] border border-white/[.08]">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#8A8A8F]">
                      <span className="text-[#EDEDED]">{log.actorRef || log.userId || 'system'}</span>
                    </td>
                    <td className="py-3 px-4 text-[#8A8A8F]">
                      {log.resourceType ? (
                        <span>
                          {log.resourceType} {log.resourceKey ? `(${log.resourceKey})` : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 text-[#8A8A8F]">
                      {log.ipAddress || 'internal'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {hasHash ? (
                        <span className="inline-flex items-center gap-1 text-[#7CFFB2] text-[11px]">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Chained</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#8A8A8F] text-[11px]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Legacy</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
