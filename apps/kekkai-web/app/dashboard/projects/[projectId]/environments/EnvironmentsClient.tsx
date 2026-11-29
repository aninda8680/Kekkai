"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createEnvironment, updateEnvironment, deleteEnvironment, cloneEnvironment } from "@/app/actions";
import { CopyCliButton } from "@/components/CopyCliButton";

interface EnvironmentItem {
  id: string;
  name: string;
  protected?: boolean;
  secretCount?: number;
}

export function EnvironmentsClient({
  projectId,
  initialEnvironments,
}: {
  projectId: string;
  initialEnvironments: EnvironmentItem[];
}) {
  const router = useRouter();
  const [environments, setEnvironments] = useState<EnvironmentItem[]>(initialEnvironments);

  // Create environment modal / form
  const [newEnvName, setNewEnvName] = useState("");
  const [newEnvProtected, setNewEnvProtected] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Clone environment state
  const [cloningEnvId, setCloningEnvId] = useState<string | null>(null);
  const [cloneTargetName, setCloneTargetName] = useState("");
  const [cloneError, setCloneError] = useState<string | null>(null);
  const [isCloning, setIsCloning] = useState(false);

  // Actions loading
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const clean = newEnvName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");

    if (!clean) {
      setCreateError("Environment name must contain letters, numbers, hyphens or underscores.");
      return;
    }

    if (environments.some((e) => e.name.toLowerCase() === clean)) {
      setCreateError(`Environment '${clean}' already exists.`);
      return;
    }

    setIsCreating(true);
    try {
      const res = await createEnvironment(projectId, clean, newEnvProtected);
      if (res.error) {
        setCreateError(res.error);
      } else if (res.environment) {
        setEnvironments([...environments, res.environment]);
        setNewEnvName("");
        setNewEnvProtected(false);
        router.refresh();
      }
    } catch {
      setCreateError("Failed to create environment");
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleProtected = async (env: EnvironmentItem) => {
    setActionLoadingId(env.id);
    try {
      const newStatus = !env.protected;
      const res = await updateEnvironment(projectId, env.id, { protected: newStatus });
      if (res.success) {
        setEnvironments(
          environments.map((e) => (e.id === env.id ? { ...e, protected: newStatus } : e))
        );
        router.refresh();
      }
    } catch {
      // ignore
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (env: EnvironmentItem) => {
    if (environments.length <= 1) {
      alert("Cannot delete the only remaining environment.");
      return;
    }

    if (!confirm(`Are you sure you want to delete environment '${env.name}' and all its secrets?`)) {
      return;
    }

    setActionLoadingId(env.id);
    try {
      const res = await deleteEnvironment(projectId, env.id);
      if (res.success) {
        setEnvironments(environments.filter((e) => e.id !== env.id));
        router.refresh();
      } else {
        alert(res.error || "Failed to delete environment");
      }
    } catch {
      alert("Error connecting to server");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloningEnvId) return;
    setCloneError(null);
    const clean = cloneTargetName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");

    if (!clean) {
      setCloneError("Target environment name is required.");
      return;
    }

    if (environments.some((e) => e.name.toLowerCase() === clean)) {
      setCloneError(`Environment '${clean}' already exists.`);
      return;
    }

    setIsCloning(true);
    try {
      const res = await cloneEnvironment(projectId, cloningEnvId, clean);
      if (res.error) {
        setCloneError(res.error);
      } else if (res.environment) {
        setEnvironments([...environments, res.environment]);
        setCloningEnvId(null);
        setCloneTargetName("");
        router.refresh();
      }
    } catch {
      setCloneError("Failed to clone environment");
    } finally {
      setIsCloning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Environment Card */}
      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-5">
        <h2 className="font-semibold text-sm text-[var(--d-text)] mb-1">
          Create environment
        </h2>
        <p className="text-[var(--d-muted)] text-xs mb-3.5">
          Branch a new environment tier (e.g. <code className="font-mono text-[var(--d-text)]">staging</code>, <code className="font-mono text-[var(--d-text)]">preview</code>, or <code className="font-mono text-[var(--d-text)]">qa</code>) to isolate secrets.
        </p>

        <form onSubmit={handleCreate} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            value={newEnvName}
            onChange={(e) => {
              setNewEnvName(e.target.value);
              if (createError) setCreateError(null);
            }}
            placeholder="e.g. sandbox, qa, preview"
            className="flex-1 bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-xs font-mono text-[var(--d-text)] placeholder:text-[var(--d-muted)] focus:outline-none focus:border-[var(--d-accent)]"
          />

          <label className="flex items-center gap-2 cursor-pointer select-none text-xs shrink-0">
            <input
              type="checkbox"
              checked={newEnvProtected}
              onChange={(e) => setNewEnvProtected(e.target.checked)}
              className="accent-[var(--d-accent)] cursor-pointer"
            />
            <span className="text-[var(--d-muted)]">Protected tier</span>
          </label>

          <button
            type="submit"
            disabled={isCreating || !newEnvName.trim()}
            className="text-xs font-medium px-4 py-2 rounded-md bg-[var(--d-accent)] text-[var(--d-accent-fg)] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {isCreating ? "Creating..." : "+ Add environment"}
          </button>
        </form>

        {createError && (
          <p className="text-xs font-mono text-red-400 mt-2">{createError}</p>
        )}
      </div>

      {/* Environments Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm text-[var(--d-text)]">
            Active environments ({environments.length})
          </h2>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-[var(--d-muted)]">CLI:</span>
            <CopyCliButton command="cloak-env env list" label="cloak-env env list" variant="compact" />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {environments.map((env) => (
            <div
              key={env.id}
              className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-4 space-y-3 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        env.protected ? "bg-[var(--d-accent)]" : "bg-[var(--d-muted)]"
                      }`}
                    />
                    <h3 className="font-mono font-medium text-sm text-[var(--d-text)] truncate capitalize">
                      {env.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {env.protected ? (
                      <span className="font-mono text-[10px] text-[var(--d-accent)] bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] px-2 py-0.5 rounded">
                        Protected
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-[var(--d-muted)] bg-[var(--d-elevated)] px-2 py-0.5 rounded border border-[var(--d-border)]">
                        Standard
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-[var(--d-muted)] tabular-nums">
                      {env.secretCount || 0} secrets
                    </span>
                  </div>
                </div>

                <p className="text-[11px] font-mono text-[var(--d-muted)] truncate">
                  {env.id}
                </p>

                <div className="mt-2.5 text-xs font-mono text-[var(--d-muted)] bg-[var(--d-bg)] px-2.5 py-1.5 rounded border border-[var(--d-border)]">
                  <code>$ cloak-env pull -e {env.name}</code>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-[var(--d-border)] flex items-center justify-between gap-2 flex-wrap">
                <Link
                  href={`/dashboard/projects/${projectId}/environments/${env.id}/secrets`}
                  className="font-mono text-xs text-[var(--d-accent)] hover:underline flex items-center gap-1"
                >
                  Manage secrets &rarr;
                </Link>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCloningEnvId(env.id);
                      setCloneTargetName(`${env.name}-copy`);
                    }}
                    className="font-mono text-[11px] px-2 py-1 rounded bg-[var(--d-elevated)] hover:bg-[var(--d-bg)] border border-[var(--d-border)] text-[var(--d-muted)] hover:text-[var(--d-text)] transition-colors cursor-pointer"
                    title="Clone all secrets to a new environment"
                  >
                    Clone
                  </button>

                  <button
                    type="button"
                    disabled={actionLoadingId === env.id}
                    onClick={() => handleToggleProtected(env)}
                    className="font-mono text-[11px] px-2 py-1 rounded bg-[var(--d-elevated)] hover:bg-[var(--d-bg)] border border-[var(--d-border)] text-[var(--d-muted)] hover:text-[var(--d-text)] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {env.protected ? "Unprotect" : "Protect"}
                  </button>

                  {environments.length > 1 && (
                    <button
                      type="button"
                      disabled={actionLoadingId === env.id}
                      onClick={() => handleDelete(env)}
                      className="font-mono text-[11px] px-2 py-1 rounded hover:bg-red-500/10 hover:border-red-500/30 border border-transparent text-[var(--d-muted)] hover:text-red-400 transition-colors cursor-pointer disabled:opacity-50"
                      title="Delete environment"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Clone Environment Modal */}
      {cloningEnvId && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--d-surface)] border border-[var(--d-border-strong)] rounded-lg shadow-2xl p-5 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--d-border)]">
              <h3 className="font-semibold text-sm text-[var(--d-text)]">
                Clone environment secrets
              </h3>
              <button
                type="button"
                onClick={() => setCloningEnvId(null)}
                className="font-mono text-sm text-[var(--d-muted)] hover:text-[var(--d-text)] cursor-pointer"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-[var(--d-muted)] leading-relaxed">
              This will duplicate all active secrets from the source environment into a new environment tier with re-wrapped keys.
            </p>

            <form onSubmit={handleClone} className="space-y-3">
              <div>
                <label className="block text-xs text-[var(--d-muted)] mb-1.5">
                  Target environment name
                </label>
                <input
                  type="text"
                  value={cloneTargetName}
                  onChange={(e) => setCloneTargetName(e.target.value)}
                  placeholder="e.g. preview, staging-test"
                  required
                  className="w-full bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-xs font-mono text-[var(--d-text)] focus:outline-none focus:border-[var(--d-accent)]"
                />
              </div>

              {cloneError && (
                <p className="text-xs font-mono text-red-400">{cloneError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCloningEnvId(null)}
                  className="text-xs px-3 py-1.5 text-[var(--d-muted)] hover:text-[var(--d-text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCloning || !cloneTargetName.trim()}
                  className="text-xs font-medium px-4 py-1.5 rounded-md bg-[var(--d-accent)] text-[var(--d-accent-fg)] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  {isCloning ? "Cloning..." : "Clone environment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default EnvironmentsClient;
