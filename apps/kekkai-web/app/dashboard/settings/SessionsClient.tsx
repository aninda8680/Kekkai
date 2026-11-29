'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { revokeWebSession, revokeCliDevice } from '@/app/actions';
import { TypedConfirmationModal } from '@/components/TypedConfirmationModal';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function SessionsClient({ 
  initialWebSessions, 
  initialCliDevices 
}: { 
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialWebSessions: any[]; 
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialCliDevices: any[]; 
}) {
  const router = useRouter();
  const [webSessions, setWebSessions] = useState(initialWebSessions);
  const [cliDevices, setCliDevices] = useState(initialCliDevices);
  
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; type: 'web' | 'cli'; name: string } | null>(null);

  const handleRevoke = async () => {
    if (!revokeTarget) return;

    if (revokeTarget.type === 'web') {
      await revokeWebSession(revokeTarget.id);
      setWebSessions(webSessions.filter(s => s.id !== revokeTarget.id));
    } else {
      await revokeCliDevice(revokeTarget.id);
      setCliDevices(cliDevices.filter(d => d.id !== revokeTarget.id));
    }
    
    setRevokeTarget(null);
    router.refresh();
  };

  return (
    <div className="space-y-5 md:space-y-6">
      <TypedConfirmationModal
        isOpen={!!revokeTarget}
        title={`Revoke ${revokeTarget?.type === 'web' ? 'Web Session' : 'CLI Device'}`}
        description={`This will permanently revoke access for "${revokeTarget?.name}". The session/device will immediately lose access to Cloak.`}
        confirmText="revoke"
        actionLabel="Revoke Access"
        onConfirm={handleRevoke}
        onCancel={() => setRevokeTarget(null)}
      />

      {/* CLI Devices */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--d-text)]">
            Authorized CLI devices
          </h2>
          <span className="font-mono text-xs text-[var(--d-muted)] tabular-nums">
            {cliDevices.length} {cliDevices.length === 1 ? 'device' : 'devices'}
          </span>
        </div>

        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--d-elevated)] border-b border-[var(--d-border)] text-[var(--d-muted)] font-mono text-[11px]">
              <tr>
                <th className="px-4 md:px-5 py-3 font-medium">Device</th>
                <th className="px-4 md:px-5 py-3 font-medium">IP Address</th>
                <th className="px-4 md:px-5 py-3 font-medium">Last Used</th>
                <th className="px-4 md:px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--d-border)] text-[var(--d-text)]">
              {cliDevices.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 md:px-5 py-8 text-center text-[var(--d-muted)] font-mono text-xs">
                    No active CLI devices. Use <code className="bg-[var(--d-bg)] border border-[var(--d-border)] px-1.5 py-0.5 rounded font-mono text-[var(--d-text)]">cloak-env login</code> to authorize a device.
                  </td>
                </tr>
              ) : (
                cliDevices.map((device) => (
                  <tr key={device.id} className="hover:bg-[var(--d-elevated)] transition-colors">
                    <td className="px-4 md:px-5 py-3 font-mono font-medium text-[var(--d-text)]">{device.name}</td>
                    <td className="px-4 md:px-5 py-3 font-mono text-[var(--d-muted)]">{device.lastIp || 'unknown'}</td>
                    <td className="px-4 md:px-5 py-3 font-mono text-[var(--d-muted)] tabular-nums">
                      {new Date(device.lastUsedAt).toLocaleString()}
                    </td>
                    <td className="px-4 md:px-5 py-3 text-right">
                      <button
                        onClick={() => setRevokeTarget({ id: device.id, type: 'cli', name: device.name })}
                        className="font-mono text-xs text-red-400 hover:underline cursor-pointer"
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Web Sessions */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--d-text)]">
            Active web sessions
          </h2>
          <span className="font-mono text-xs text-[var(--d-muted)] tabular-nums">
            {webSessions.length} {webSessions.length === 1 ? 'session' : 'sessions'}
          </span>
        </div>

        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--d-elevated)] border-b border-[var(--d-border)] text-[var(--d-muted)] font-mono text-[11px]">
              <tr>
                <th className="px-4 md:px-5 py-3 font-medium">Browser / Device</th>
                <th className="px-4 md:px-5 py-3 font-medium">IP Address</th>
                <th className="px-4 md:px-5 py-3 font-medium">Started</th>
                <th className="px-4 md:px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--d-border)] text-[var(--d-text)]">
              {webSessions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 md:px-5 py-8 text-center text-[var(--d-muted)] font-mono text-xs">
                    No active web sessions.
                  </td>
                </tr>
              ) : (
                webSessions.map((session) => (
                  <tr key={session.id} className="hover:bg-[var(--d-elevated)] transition-colors">
                    <td className="px-4 md:px-5 py-3 truncate max-w-[200px] font-mono text-[var(--d-text)]" title={session.userAgent || 'unknown'}>
                      {session.userAgent || 'unknown device'}
                    </td>
                    <td className="px-4 md:px-5 py-3 font-mono text-[var(--d-muted)]">{session.ipAddress || 'unknown'}</td>
                    <td className="px-4 md:px-5 py-3 font-mono text-[var(--d-muted)] tabular-nums">
                      {new Date(session.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 md:px-5 py-3 text-right">
                      <button
                        onClick={() => setRevokeTarget({ id: session.id, type: 'web', name: session.ipAddress || session.id })}
                        className="font-mono text-xs text-red-400 hover:underline cursor-pointer"
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
