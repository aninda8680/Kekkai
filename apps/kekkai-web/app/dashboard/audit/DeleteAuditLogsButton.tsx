'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { deleteAuditLogs } from '@/app/actions';
import { TypedConfirmationModal } from '@/components/TypedConfirmationModal';

export function DeleteAuditLogsButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await deleteAuditLogs();
      if (res && res.error) {
        setError(res.error);
      } else {
        setIsOpen(false);
        router.refresh();
      }
    } catch {
      setError('Failed to delete audit logs. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative">
      <TypedConfirmationModal
        isOpen={isOpen}
        title="Delete Audit Logs"
        description="This will permanently purge your recorded audit log entries from the ledger. This action cannot be reversed."
        confirmText="delete logs"
        actionLabel={loading ? 'Deleting...' : 'Delete All Logs'}
        onConfirm={handleDelete}
        onCancel={() => {
          setIsOpen(false);
          setError(null);
        }}
      />

      <button
        type="button"
        onClick={() => setIsOpen(true)}
        disabled={disabled || loading}
        className="px-3 py-1.5 text-xs font-mono bg-[var(--d-elevated)] hover:bg-red-500/10 text-[var(--d-muted)] hover:text-red-400 border border-[var(--d-border)] hover:border-red-500/30 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="Delete all audit logs"
        id="delete-audit-logs-button"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.8}
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
          />
        </svg>
        <span>Delete Audit Logs</span>
      </button>

      {error && (
        <span className="absolute right-0 top-full mt-1 text-[11px] font-mono text-red-400 bg-red-500/10 border border-red-500/30 rounded px-2 py-0.5 whitespace-nowrap z-10">
          {error}
        </span>
      )}
    </div>
  );
}
