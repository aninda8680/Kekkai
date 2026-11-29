'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createServiceToken, revokeServiceToken } from '@/app/actions';
import { TypedConfirmationModal } from '@/components/TypedConfirmationModal';
import { CopyCliButton } from '@/components/CopyCliButton';

export function TokensClient({ projectId, initialTokens, environments }: { 
  projectId: string; 
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialTokens: any[]; 
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  environments: any[]; 
}) {
  const router = useRouter();
  const [tokens, setTokens] = useState(initialTokens);
  const [isCreating, setIsCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // New token form state
  const [name, setName] = useState('');
  const [environmentId, setEnvironmentId] = useState(environments[0]?.id || '');
  const [ttlDays, setTtlDays] = useState(30);

  // Result state
  const [newToken, setNewToken] = useState<{ token: string; name: string } | null>(null);

  // Revoke state
  const [tokenToRevoke, setTokenToRevoke] = useState<{ id: string; name: string } | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    const res = await createServiceToken(projectId, name, environmentId, ttlDays);
    setLoading(false);

    if (res.error) {
      setError(res.error);
    } else {
      setNewToken({ token: res.token, name: res.name });
      setIsCreating(false);
      setName('');
      router.refresh();
    }
  };

  const handleRevoke = async () => {
    if (!tokenToRevoke) return;
    
    await revokeServiceToken(projectId, tokenToRevoke.id);
    setTokens(tokens.filter(t => t.id !== tokenToRevoke.id));
    setTokenToRevoke(null);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* New Token Result Modal */}
      {newToken && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 backdrop-blur-xs">
          <div className="rounded-lg border border-[var(--d-border-strong)] bg-[var(--d-surface)] shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="p-6">
              <h3 className="text-base font-semibold text-[var(--d-text)] mb-2">
                Token created: <span className="font-mono text-[var(--d-accent)]">{newToken.name}</span>
              </h3>
              
              <div className="bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] text-[var(--d-accent)] p-3 rounded-md text-xs mb-4">
                Copy this token now. For security reasons, it will not be displayed again.
              </div>

              <div className="bg-[var(--d-bg)] border border-[var(--d-border)] p-3 font-mono text-xs text-[var(--d-text)] mb-5 select-all rounded-md flex items-center justify-between gap-3">
                <span className="break-all">{newToken.token}</span>
                <CopyCliButton command={newToken.token} label="Copy" variant="compact" />
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => setNewToken(null)}
                  className="text-xs font-medium bg-[var(--d-accent)] text-[var(--d-accent-fg)] px-4 py-2 rounded-md hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <TypedConfirmationModal
        isOpen={!!tokenToRevoke}
        title="Revoke Service Token"
        description={`This will permanently revoke access for "${tokenToRevoke?.name}". Any systems currently using this token will immediately receive 401 Unauthorized errors.`}
        confirmText={`revoke ${tokenToRevoke?.name}`}
        actionLabel="Revoke Token"
        onConfirm={handleRevoke}
        onCancel={() => setTokenToRevoke(null)}
      />

      {/* Create Button & Form */}
      {!isCreating ? (
        <button
          onClick={() => setIsCreating(true)}
          className="text-xs font-medium bg-[var(--d-accent)] text-[var(--d-accent-fg)] px-3.5 py-2 rounded-md hover:opacity-90 transition-opacity flex items-center gap-1.5 cursor-pointer"
        >
          <span>+</span>
          Create service token
        </button>
      ) : (
        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-5">
          <h3 className="text-sm font-semibold text-[var(--d-text)] mb-4">
            Create service token
          </h3>
          <form onSubmit={handleCreate} className="space-y-4 max-w-md">
            <div>
              <label className="block text-xs text-[var(--d-muted)] mb-1.5">Token name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. github-actions-prod"
                className="w-full bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-[var(--d-text)] font-mono text-xs focus:outline-none focus:border-[var(--d-accent)]"
                required
                pattern="^[a-zA-Z0-9_-]+$"
                title="Alphanumeric, hyphens, and underscores only"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--d-muted)] mb-1.5">Environment scope</label>
              <select
                value={environmentId}
                onChange={(e) => setEnvironmentId(e.target.value)}
                className="w-full bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-[var(--d-text)] font-mono text-xs focus:outline-none focus:border-[var(--d-accent)]"
                required
              >
                {environments.map(env => (
                  <option key={env.id} value={env.id}>{env.name}</option>
                ))}
              </select>
              <p className="text-[11px] text-[var(--d-muted)] mt-1">Read-only access scoped to this environment.</p>
            </div>
            <div>
              <label className="block text-xs text-[var(--d-muted)] mb-1.5">Expiration (days)</label>
              <input
                type="number"
                min="1"
                max="90"
                value={ttlDays}
                onChange={(e) => setTtlDays(parseInt(e.target.value))}
                className="w-full bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-[var(--d-text)] font-mono text-xs focus:outline-none focus:border-[var(--d-accent)]"
                required
              />
              <p className="text-[11px] text-[var(--d-muted)] mt-1">Maximum 90 days.</p>
            </div>
            
            {error && <p className="text-red-400 font-mono text-xs">{error}</p>}

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => { setIsCreating(false); setError(''); }}
                className="px-3.5 py-1.5 text-xs text-[var(--d-muted)] hover:text-[var(--d-text)] border border-[var(--d-border)] bg-[var(--d-elevated)] rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="text-xs font-medium bg-[var(--d-accent)] text-[var(--d-accent-fg)] px-4 py-1.5 rounded-md hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {loading ? 'Creating...' : 'Create token'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Token List */}
      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--d-elevated)] border-b border-[var(--d-border)] text-[var(--d-muted)] font-mono text-[11px]">
              <tr>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Environment</th>
                <th className="px-5 py-3 font-medium">Expires</th>
                <th className="px-5 py-3 font-medium">Last Used</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--d-border)] text-[var(--d-text)]">
              {tokens.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-[var(--d-muted)] font-mono text-xs">
                    No active service tokens.
                  </td>
                </tr>
              ) : (
                tokens.map((token) => (
                  <tr key={token.id} className="hover:bg-[var(--d-elevated)] transition-colors">
                    <td className="px-5 py-3.5 font-mono font-medium text-[var(--d-text)]">{token.name}</td>
                    <td className="px-5 py-3.5">
                      <span className="bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] text-[var(--d-accent)] px-2 py-0.5 rounded text-[11px] font-mono">
                        {token.environmentName}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[var(--d-muted)] tabular-nums">
                      {new Date(token.expiresAt).toLocaleDateString()}
                      {new Date(token.expiresAt) < new Date() && (
                        <span className="ml-2 text-red-400">Expired</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[var(--d-muted)] tabular-nums">
                      {token.lastUsedAt ? (
                        <span title={token.lastIp || 'unknown IP'}>
                          {new Date(token.lastUsedAt).toLocaleDateString()}
                        </span>
                      ) : 'Never'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => setTokenToRevoke(token)}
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
