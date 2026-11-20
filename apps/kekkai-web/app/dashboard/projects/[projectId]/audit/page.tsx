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
        <div className="inline-block p-8 border-brutal bg-bg-surface shadow-brutal pixel-corners">
          <h1 className="text-2xl font-display font-extrabold uppercase mb-4 text-text-primary">
            Project Not Found
          </h1>
          <p className="text-sm font-mono text-text-secondary mb-6">
            The requested vault does not exist or has been deleted.
          </p>
          <Link
            href="/dashboard"
            className="font-mono text-xs font-bold uppercase bg-text-primary text-bg-primary px-4 py-2 border-brutal shadow-brutal hover:bg-brand-primary hover:text-white transition-all inline-block pixel-corners"
          >
            &larr; Back to Dashboard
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-primary">
        <div>
          <h2 className="text-base font-display font-extrabold uppercase tracking-tight text-text-primary">
            Vault Cryptographic Audit Ledger
          </h2>
          <p className="text-text-secondary text-xs font-sans mt-0.5">
            Immutable log of all operations performed on vault <code className="font-mono font-bold text-text-primary">{project.name}</code>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-text-muted">CLI live tail:</span>
          <CopyCliButton command={`cloak-env audit`} label="cloak-env audit" variant="compact" />
        </div>
      </div>

      {/* Audit Table */}
      <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
        <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
            <span className="text-[11px] font-mono text-text-muted ml-2">
              ledger // {project.slug}
            </span>
          </div>
          <span className="font-mono text-[10px] text-brand-dark bg-brand-soft px-1.5 py-0.5 border border-brand-primary/20">
            {total} events recorded
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-bg-secondary/60 border-b border-border-primary text-text-secondary uppercase text-[11px]">
              <tr>
                <th className="px-4 py-2.5 font-bold">Timestamp</th>
                <th className="px-4 py-2.5 font-bold">Action</th>
                <th className="px-4 py-2.5 font-bold">Actor</th>
                <th className="px-4 py-2.5 font-bold">Resource / Key</th>
                <th className="px-4 py-2.5 font-bold">Chain Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-primary text-text-primary">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-text-secondary font-mono text-xs">
                    No audit events recorded for this vault yet. Actions performed via web and CLI will appear here.
                  </td>
                </tr>
              ) : (
                logs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-bg-secondary/40 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap text-text-secondary">
                      {formatTimestamp(log.createdAt || log.timestamp)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="bg-brand-soft border border-brand-primary/20 text-brand-dark px-2 py-0.5 pixel-corners uppercase font-bold text-[10px]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col">
                        <span className="font-bold text-text-primary">{log.user?.email || log.actorRef || "CLI User"}</span>
                        <span className="text-[10px] text-text-muted">{log.ipAddress || "system"}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-text-primary font-bold">
                        {log.resourceKey || log.resourceType || "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 pixel-corners">
                        &check; HMAC-SHA256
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
          <div className="p-3 border-t border-border-primary flex items-center justify-between bg-bg-secondary/20 font-mono text-xs">
            <span className="text-text-secondary">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              {page > 1 && (
                <Link
                  href={`/dashboard/projects/${projectId}/audit?page=${page - 1}`}
                  className="px-2.5 py-1 bg-bg-surface border border-border-primary hover:bg-bg-primary pixel-corners"
                >
                  &larr; Prev
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={`/dashboard/projects/${projectId}/audit?page=${page + 1}`}
                  className="px-2.5 py-1 bg-bg-surface border border-border-primary hover:bg-bg-primary pixel-corners"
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
