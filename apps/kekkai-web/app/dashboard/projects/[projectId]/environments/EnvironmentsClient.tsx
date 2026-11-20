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
      <div className="border-brutal bg-bg-surface shadow-brutal p-4 sm:p-5 pixel-corners">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-2 h-2 rounded-full bg-brand-primary" />
          <h2 className="font-display font-extrabold uppercase text-sm tracking-tight text-text-primary">
            Create Environment Tier
          </h2>
        </div>
        <p className="text-text-secondary text-xs font-sans mb-3">
          Branch a new environment tier (e.g. <code className="font-mono text-text-primary">staging</code>, <code className="font-mono text-text-primary">preview</code>, or <code className="font-mono text-text-primary">qa</code>) to isolate secrets.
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
            className="flex-1 bg-bg-primary border border-border-primary px-3 py-2 text-xs font-mono text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary pixel-corners"
          />

          <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-mono shrink-0">
            <input
              type="checkbox"
              checked={newEnvProtected}
              onChange={(e) => setNewEnvProtected(e.target.checked)}
              className="accent-brand-primary cursor-pointer"
            />
            <span className="text-text-secondary">Protected Tier</span>
          </label>

          <button
            type="submit"
            disabled={isCreating || !newEnvName.trim()}
            className="font-mono text-xs font-bold uppercase px-4 py-2 bg-text-primary text-bg-primary hover:bg-brand-primary hover:text-white border-brutal shadow-brutal transition-all pixel-corners cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {isCreating ? "Creating..." : "+ Add Environment"}
          </button>
        </form>

        {createError && (
          <p className="text-xs font-mono text-red-500 mt-2">{createError}</p>
        )}
      </div>

      {/* Environments Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-extrabold uppercase text-base tracking-tight text-text-primary">
            Active Environments ({environments.length})
          </h2>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-text-muted">CLI:</span>
            <CopyCliButton command="cloak-env env list" label="cloak-env env list" variant="compact" />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {environments.map((env) => (
            <div
              key={env.id}
              className="border-brutal bg-bg-surface p-4 shadow-brutal pixel-corners space-y-3 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        env.protected ? "bg-accent-orange" : "bg-brand-primary"
                      }`}
                    />
                    <h3 className="font-mono font-bold text-base text-text-primary truncate uppercase">
                      {env.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {env.protected ? (
                      <span className="font-mono text-[10px] font-bold text-accent-orange bg-accent-orange/10 border border-accent-orange/30 px-2 py-0.5 uppercase">
                        Protected
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] font-bold text-text-secondary bg-bg-secondary px-2 py-0.5 border border-border-primary uppercase">
                        Standard
                      </span>
                    )}
                    <span className="font-mono text-[11px] font-bold bg-brand-soft text-brand-dark px-2 py-0.5 border border-brand-primary/20">
                      {env.secretCount || 0} secrets
                    </span>
                  </div>
                </div>

                <p className="text-[10px] font-mono text-text-muted truncate">
                  ID: {env.id}
                </p>

                <div className="mt-2 text-xs font-mono text-text-secondary bg-bg-primary p-2 border border-border-primary pixel-corners">
                  <code>cloak-env pull -e {env.name}</code>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-border-primary flex items-center justify-between gap-2 flex-wrap">
                <Link
                  href={`/dashboard/projects/${projectId}/environments/${env.id}/secrets`}
                  className="font-mono text-xs font-bold uppercase text-brand-dark bg-brand-soft hover:bg-brand-primary hover:text-white px-3 py-1.5 border border-brand-primary/30 pixel-corners transition-all flex items-center gap-1"
                >
                  Manage Secrets &rarr;
                </Link>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCloningEnvId(env.id);
                      setCloneTargetName(`${env.name}-copy`);
                    }}
                    className="font-mono text-[11px] font-bold uppercase px-2 py-1 bg-bg-secondary hover:bg-bg-elevated border border-border-primary pixel-corners text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                    title="Clone all secrets to a new environment"
                  >
                    Clone
                  </button>

                  <button
                    type="button"
                    disabled={actionLoadingId === env.id}
                    onClick={() => handleToggleProtected(env)}
                    className="font-mono text-[11px] font-bold uppercase px-2 py-1 bg-bg-secondary hover:bg-bg-elevated border border-border-primary pixel-corners text-text-secondary hover:text-text-primary transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {env.protected ? "Unprotect" : "Protect"}
                  </button>

                  {environments.length > 1 && (
                    <button
                      type="button"
                      disabled={actionLoadingId === env.id}
                      onClick={() => handleDelete(env)}
                      className="font-mono text-[11px] font-bold uppercase px-2 py-1 hover:bg-red-500/10 hover:border-red-500/30 border border-transparent pixel-corners text-text-muted hover:text-red-500 transition-colors cursor-pointer disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-bg-surface border-brutal shadow-brutal p-5 max-w-md w-full pixel-corners space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border-primary">
              <h3 className="font-display font-extrabold uppercase text-sm text-text-primary">
                Clone Environment Secrets
              </h3>
              <button
                type="button"
                onClick={() => setCloningEnvId(null)}
                className="font-mono text-sm text-text-muted hover:text-text-primary font-bold cursor-pointer"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-text-secondary font-sans leading-relaxed">
              This will duplicate all active secrets from source environment into a new environment tier with re-wrapped keys.
            </p>

            <form onSubmit={handleClone} className="space-y-3">
              <div>
                <label className="block font-mono text-xs uppercase font-bold text-text-primary mb-1">
                  Target Environment Name
                </label>
                <input
                  type="text"
                  value={cloneTargetName}
                  onChange={(e) => setCloneTargetName(e.target.value)}
                  placeholder="e.g. preview, staging-test"
                  required
                  className="w-full bg-bg-primary border border-border-primary px-3 py-2 text-xs font-mono text-text-primary focus:outline-none focus:border-brand-primary pixel-corners"
                />
              </div>

              {cloneError && (
                <p className="text-xs font-mono text-red-500">{cloneError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCloningEnvId(null)}
                  className="font-mono text-xs font-bold uppercase px-3 py-1.5 text-text-secondary hover:text-text-primary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCloning || !cloneTargetName.trim()}
                  className="font-mono text-xs font-bold uppercase px-4 py-1.5 bg-brand-primary text-white border-brutal shadow-brutal active:translate-y-0.5 active:shadow-none transition-all pixel-corners cursor-pointer disabled:opacity-50"
                >
                  {isCloning ? "Cloning..." : "Clone Environment &rarr;"}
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
