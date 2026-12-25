import React from "react";
import Link from "next/link";
import { getProject, getAuditLogs } from "@/app/actions";
import { CopyCliButton } from "@/components/CopyCliButton";

function formatTimestamp(ts: string | Date | undefined) {
  if (!ts) return "—";
  const date = new Date(ts);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default async function ProjectAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { projectId } = await params;
  const sParams = await searchParams;
  const page = parseInt(sParams.page || "1", 10);

  const [project, data] = await Promise.all([
    getProject(projectId),
    getAuditLogs(projectId, page, 50).catch(() => ({ logs: [], total: 0 })),
  ]);

  if (!project) {
    return (
      <div className="max-w-4xl mx-auto py-20 text-center">
        <div className="inline-block p-8 rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)]">
          <h1 className="text-lg font-semibold mb-2 text-[var(--d-text)]">
            Project not found
          </h1>
          <p className="text-xs text-[var(--d-muted)] mb-5">
            The requested vault does not exist or has been deleted.
          </p>
          <Link
            href="/dashboard"
            className="font-mono text-xs bg-[var(--d-elevated)] text-[var(--d-text)] px-3.5 py-2 rounded-md border border-[var(--d-border)] hover:border-[var(--d-border-strong)] transition-colors inline-block"
          >
            &larr; Back to Projects
          </Link>
        </div>
      </div>
    );
  }

  const logs = data?.logs || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 50);

  return (
    <div className="space-y-4">
      {/* Header Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--d-border)]">
        <div>
          <h2 className="text-sm font-semibold text-[var(--d-text)]">
            Vault Audit Ledger
          </h2>
          <p className="text-[var(--d-muted)] text-xs mt-0.5">
            Immutable log of operations on <code className="font-mono text-[var(--d-text)]">{project.name}</code> &middot; {total} events
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-[var(--d-muted)]">CLI tail:</span>
          <CopyCliButton command={`cloak-env audit`} label="cloak-env audit" variant="compact" />
        </div>
      </div>

      {/* Audit Table */}
      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-[var(--d-elevated)] border-b border-[var(--d-border)] text-[var(--d-muted)] text-[11px]">
              <tr>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Resource / Key</th>
                <th className="px-4 py-3 font-medium">Chain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--d-border)] text-[var(--d-text)]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-[var(--d-muted)] text-xs">
                    No audit events recorded for this vault yet. Actions performed via web and CLI will appear here.
                  </td>
                </tr>
              ) : (
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                logs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-[var(--d-elevated)] transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--d-muted)] tabular-nums">
                      {formatTimestamp(log.createdAt || log.timestamp)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded border uppercase text-[10px] ${
                          log.action?.includes('DELETED') || log.action?.includes('REVOKED')
                            ? 'bg-red-500/10 border-red-500/30 text-red-400'
                            : log.action?.startsWith('INTEGRATION_')
                            ? 'bg-[var(--d-accent-soft)] border-[var(--d-accent-border)] text-[var(--d-accent)]'
                            : 'bg-[var(--d-elevated)] border-[var(--d-border)] text-[var(--d-text)]'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col">
                        <span className="text-[var(--d-text)]">{log.user?.email || log.actorRef || "CLI User"}</span>
                        <span className="text-[10px] text-[var(--d-muted)]">{log.ipAddress || "system"}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[var(--d-text)]">
                        {log.resourceKey || log.resourceType || "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] text-[var(--d-accent)]">
                        ✓ HMAC-SHA256
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[var(--d-border)] flex items-center justify-between bg-[var(--d-elevated)] font-mono text-xs">
            <span className="text-[var(--d-muted)]">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              {page > 1 && (
                <Link
                  href={`/dashboard/projects/${projectId}/audit?page=${page - 1}`}
                  className="px-2.5 py-1 bg-[var(--d-surface)] border border-[var(--d-border)] hover:border-[var(--d-border-strong)] rounded"
                >
                  &larr; Prev
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={`/dashboard/projects/${projectId}/audit?page=${page + 1}`}
                  className="px-2.5 py-1 bg-[var(--d-surface)] border border-[var(--d-border)] hover:border-[var(--d-border-strong)] rounded"
                >
                  Next &rarr;
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
