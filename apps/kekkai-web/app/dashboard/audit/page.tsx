import React from 'react';
import { getAuditLogs } from '@/app/actions';
import { DeleteAuditLogsButton } from './DeleteAuditLogsButton';

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const page = parseInt(params.page || '1', 10);
  const data = await getAuditLogs(undefined, page, 50);

  const logs = data?.logs || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 50);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="pb-4 border-b border-[var(--d-border)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[var(--d-text)]">
            Audit Logs
          </h1>
          <p className="text-[var(--d-muted)] text-xs mt-1">
            Immutable cryptographic log of all access events. Secret values are never recorded.
          </p>
        </div>
        <div className="shrink-0">
          <DeleteAuditLogsButton disabled={logs.length === 0} />
        </div>
      </div>

      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--d-border)] bg-[var(--d-elevated)] text-[var(--d-muted)] font-mono text-[11px]">
              <tr>
                <th className="px-4 md:px-5 py-3 font-medium">Timestamp</th>
                <th className="px-4 md:px-5 py-3 font-medium">Action</th>
                <th className="px-4 md:px-5 py-3 font-medium">Actor</th>
                <th className="px-4 md:px-5 py-3 font-medium">Resource</th>
                <th className="px-4 md:px-5 py-3 font-medium">Hash Chain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--d-border)] text-[var(--d-text)]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-[var(--d-muted)] font-mono text-xs">
                    No audit logs recorded yet.
                  </td>
                </tr>
              ) : (
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                logs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-[var(--d-elevated)] transition-colors">
                    <td className="px-4 md:px-5 py-3 whitespace-nowrap text-[var(--d-muted)] font-mono tabular-nums">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="px-4 md:px-5 py-3 font-mono">
                      <span className="bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] text-[var(--d-accent)] px-2 py-0.5 rounded text-[10px] font-medium uppercase">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 md:px-5 py-3">
                      <div className="flex flex-col">
                        <span className="text-[var(--d-text)] font-mono">{log.user?.email || 'System'}</span>
                        <span className="text-[10px] text-[var(--d-muted)] font-mono">{log.ipAddress || 'unknown ip'}</span>
                      </div>
                    </td>
                    <td className="px-4 md:px-5 py-3">
                      <div className="flex flex-col">
                        <span className="text-[var(--d-text)] font-mono capitalize">
                          {(log.resourceType || 'system').toLowerCase()}
                        </span>
                        <span className="text-[10px] text-[var(--d-muted)] font-mono max-w-[160px] truncate" title={log.resourceId || ''}>
                          {log.resourceId || '—'}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 md:px-5 py-3 font-mono text-[var(--d-muted)] truncate max-w-[140px]" title={log.rowHash}>
                      {log.rowHash ? log.rowHash.substring(0, 16) + '...' : 'legacy'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="bg-[var(--d-elevated)] border-t border-[var(--d-border)] px-5 py-3 flex items-center justify-between">
            <span className="text-xs text-[var(--d-muted)] font-mono tabular-nums">
              Showing {(page - 1) * 50 + 1}–{Math.min(page * 50, total)} of {total}
            </span>
            <div className="flex gap-2">
              <a
                href={page > 1 ? `/dashboard/audit?page=${page - 1}` : '#'}
                className={`px-3 py-1 rounded border border-[var(--d-border)] font-mono text-xs transition-colors ${page > 1 ? 'hover:border-[var(--d-border-strong)] bg-[var(--d-surface)] text-[var(--d-text)]' : 'opacity-40 cursor-not-allowed text-[var(--d-muted)] bg-[var(--d-surface)]'}`}
              >
                Prev
              </a>
              <a
                href={page < totalPages ? `/dashboard/audit?page=${page + 1}` : '#'}
                className={`px-3 py-1 rounded border border-[var(--d-border)] font-mono text-xs transition-colors ${page < totalPages ? 'hover:border-[var(--d-border-strong)] bg-[var(--d-surface)] text-[var(--d-text)]' : 'opacity-40 cursor-not-allowed text-[var(--d-muted)] bg-[var(--d-surface)]'}`}
              >
                Next
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function formatTimestamp(raw: any): string {
  if (!raw) return '—';
  try {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toISOString().replace('T', ' ').substring(0, 19);
  } catch {
    return String(raw);
  }
}
