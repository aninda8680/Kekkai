"use client";

import React, { useState, useId } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createProject } from "../../../actions";

interface CollaboratorDraft {
  id: string;
  email: string;
  role: "ADMIN" | "DEVELOPER" | "VIEWER";
}

export default function NewProjectPage() {
  const [name, setName] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [isSlugManual, setIsSlugManual] = useState(false);
  const [description, setDescription] = useState("");
  
  // Settings: Environments
  const [environments, setEnvironments] = useState<string[]>([
    "development",
    "staging",
    "production",
  ]);
  const [customEnvInput, setCustomEnvInput] = useState("");
  const [protectProduction, setProtectProduction] = useState(true);

  // Collaborators
  const [collaborators, setCollaborators] = useState<CollaboratorDraft[]>([]);
  const [collabEmail, setCollabEmail] = useState("");
  const [collabRole, setCollabRole] = useState<"ADMIN" | "DEVELOPER" | "VIEWER">("DEVELOPER");
  const [collabError, setCollabError] = useState<string | null>(null);

  // Form State
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  // Compute slug
  const computedSlug = isSlugManual
    ? customSlug.toLowerCase().trim().replace(/[^a-z0-9-]+/g, "-")
    : name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

  const handleAddCollaborator = (e: React.FormEvent) => {
    e.preventDefault();
    setCollabError(null);
    const email = collabEmail.trim().toLowerCase();

    if (!email) return;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setCollabError("Please enter a valid email address");
      return;
    }

    if (collaborators.some((c) => c.email === email)) {
      setCollabError("This collaborator is already added");
      return;
    }

    setCollaborators([...collaborators, { id: Math.random().toString(), email, role: collabRole }]);
    setCollabEmail("");
  };

  const handleRemoveCollaborator = (id: string) => {
    setCollaborators(collaborators.filter((c) => c.id !== id));
  };

  const handleAddCustomEnv = (e: React.KeyboardEvent | React.MouseEvent) => {
    if ("key" in e && e.key !== "Enter") return;
    e.preventDefault();
    const clean = customEnvInput.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (!clean) return;
    if (!environments.includes(clean)) {
      setEnvironments([...environments, clean]);
    }
    setCustomEnvInput("");
  };

  const handleToggleEnv = (envName: string) => {
    if (environments.length === 1 && environments.includes(envName)) return; // Keep at least one
    if (environments.includes(envName)) {
      setEnvironments(environments.filter((e) => e !== envName));
    } else {
      setEnvironments([...environments, envName]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await createProject({
        name,
        slug: computedSlug || undefined,
        environments,
        collaborators: collaborators.map((c) => ({ email: c.email, role: c.role })),
      });

      if (res.error) {
        setError(res.error);
        setLoading(false);
      } else {
        router.push(`/dashboard/projects/${res.id}`);
      }
    } catch {
      setError("Failed to create project vault");
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto py-2 sm:py-4 space-y-4">
      {/* Back button & Breadcrumb */}
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard"
          className="text-text-secondary hover:text-text-primary flex items-center gap-2 font-mono text-xs transition-colors w-fit"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Back to Dashboard
        </Link>
        <span className="font-mono text-[11px] text-text-muted hidden sm:inline">
          Step 1 of 2: Create Vault
        </span>
      </div>

      <div className="border-brutal bg-bg-surface shadow-brutal overflow-hidden pixel-corners">
        {/* Terminal Title Bar */}
        <div className="h-8 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
            <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
            <span className="font-mono text-[11px] text-text-muted ml-2">
              kekkai // create-vault
            </span>
          </div>
          <span className="font-mono text-[10px] text-brand-dark bg-brand-soft px-2 py-0.5 border border-brand-primary/20 uppercase font-bold">
            NEW VAULT
          </span>
        </div>

        {/* Header */}
        <div className="p-5 md:p-6 lg:p-7 border-b border-border-primary bg-bg-secondary/30">
          <div className="font-mono text-[10px] font-bold text-brand-dark bg-brand-soft uppercase tracking-widest mb-1.5 border border-brand-primary/20 px-2 py-0.5 inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 bg-brand-primary" />
            VAULT INITIALIZATION
          </div>
          <h1 className="text-xl md:text-2xl font-display font-extrabold uppercase tracking-tight text-text-primary">
            Create a New Project Vault
          </h1>
          <p className="text-text-secondary text-xs font-sans mt-1 leading-relaxed">
            A project vault securely stores your encrypted secrets, environment tiers, and access rules.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-5 md:p-6 lg:p-7 space-y-6">
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-mono p-3 border-l-4 border-l-red-500 flex items-center gap-2 pixel-corners">
              <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Name & Slug */}
          <div className="space-y-4 pb-6 border-b border-border-primary/60">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Vault Name */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="name" className="block font-mono text-xs font-bold uppercase tracking-wider text-text-primary">
                    1. Project Vault Name <span className="text-brand-primary">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-text-muted">Required</span>
                </div>
                <input
                  type="text"
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. backend-api or auth-service"
                  required
                  autoFocus
                  className="w-full bg-bg-primary border border-border-primary px-3.5 py-2.5 text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary font-mono text-sm transition-all pixel-corners"
                />
                <p className="text-[11px] text-text-secondary font-sans mt-1">
                  Great project names are short, memorable, and scoped to the service.
                </p>
              </div>

              {/* Slug identifier */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-mono text-xs font-bold uppercase tracking-wider text-text-primary">
                    CLI &amp; Dashboard Slug
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsSlugManual(!isSlugManual)}
                    className="font-mono text-[10px] uppercase font-bold text-brand-dark hover:underline cursor-pointer"
                  >
                    {isSlugManual ? "Auto-generate" : "Customize"}
                  </button>
                </div>

                <div className="bg-bg-primary border border-border-primary p-2.5 pixel-corners flex items-center min-h-[42px]">
                  {isSlugManual ? (
                    <input
                      type="text"
                      value={customSlug}
                      onChange={(e) => setCustomSlug(e.target.value)}
                      placeholder="custom-slug-identifier"
                      className="w-full bg-bg-surface border border-border-primary px-2.5 py-1 text-xs font-mono text-text-primary focus:outline-none focus:border-brand-primary"
                    />
                  ) : (
                    <div className="font-mono text-xs text-text-primary flex items-center gap-1.5 truncate">
                      <span className="text-text-muted">kekkai.vault /</span>
                      <span className="font-bold text-brand-dark bg-brand-soft/60 px-1.5 py-0.5 border border-brand-primary/20 truncate">
                        {computedSlug || "your-project-slug"}
                      </span>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-text-secondary font-sans mt-1">
                  Connect code using <code className="font-mono font-bold">cloak-env link {computedSlug || "slug"}</code> or copy the direct Project URL from the dashboard.
                </p>
              </div>
            </div>

            {/* Description */}
            <div>
              <label htmlFor="description" className="block font-mono text-xs font-bold uppercase tracking-wider text-text-secondary mb-1.5">
                Description <span className="text-text-muted font-normal lowercase">(optional)</span>
              </label>
              <input
                type="text"
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional short description of the service and credentials"
                className="w-full bg-bg-primary border border-border-primary px-3 py-2 text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary font-mono text-xs transition-all pixel-corners"
              />
            </div>
          </div>

          {/* Section 2: Environment Settings */}
          <div className="space-y-4 pb-6 border-b border-border-primary/60">
            <div className="flex items-center justify-between">
              <label className="block font-mono text-xs font-bold uppercase tracking-wider text-text-primary">
                2. Environments &amp; Security Tiers
              </label>
              <span className="text-[11px] font-mono text-brand-dark bg-brand-soft px-2 py-0.5 border border-brand-primary/20">
                {environments.length} configured
              </span>
            </div>
            <p className="text-[11px] text-text-secondary font-sans leading-tight">
              Select which environments to scaffold immediately. You can branch or clone environments later.
            </p>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
              <div className="lg:col-span-2 space-y-3">
                {/* Environment Pills */}
                <div className="flex flex-wrap gap-2">
                  {["development", "staging", "production"].map((env) => {
                    const isSelected = environments.includes(env);
                    return (
                      <button
                        key={env}
                        type="button"
                        onClick={() => handleToggleEnv(env)}
                        className={`font-mono text-xs font-bold px-3 py-1.5 border pixel-corners transition-all flex items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? "bg-brand-soft text-brand-dark border-brand-primary/40 shadow-xs"
                            : "bg-bg-primary text-text-muted border-border-primary hover:border-text-secondary"
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? "bg-brand-primary" : "bg-text-muted"}`} />
                        {env}
                      </button>
                    );
                  })}

                  {environments
                    .filter((e) => !["development", "staging", "production"].includes(e))
                    .map((env) => (
                      <span
                        key={env}
                        className="font-mono text-xs font-bold px-3 py-1.5 border bg-brand-soft text-brand-dark border-brand-primary/40 pixel-corners flex items-center gap-1.5"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-brand-primary" />
                        {env}
                        <button
                          type="button"
                          onClick={() => handleToggleEnv(env)}
                          className="ml-1 text-text-muted hover:text-red-500 font-bold"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                </div>

                {/* Custom Env Adder */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customEnvInput}
                    onChange={(e) => setCustomEnvInput(e.target.value)}
                    onKeyDown={handleAddCustomEnv}
                    placeholder="+ add custom environment (e.g. preview, qa)"
                    className="bg-bg-primary border border-border-primary px-3 py-1.5 text-xs font-mono text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary flex-1 pixel-corners"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomEnv}
                    className="bg-bg-secondary hover:bg-bg-elevated border border-border-primary px-3 py-1.5 text-xs font-mono font-bold text-text-secondary hover:text-text-primary pixel-corners cursor-pointer transition-colors"
                  >
                    Add Tier
                  </button>
                </div>
              </div>

              {/* Protected Production Flag Card */}
              <div className="lg:col-span-1 bg-bg-primary border border-border-primary p-3 pixel-corners flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="protectProduction"
                  checked={protectProduction}
                  onChange={(e) => setProtectProduction(e.target.checked)}
                  className="mt-1 accent-brand-primary cursor-pointer shrink-0"
                />
                <label htmlFor="protectProduction" className="cursor-pointer select-none text-xs">
                  <span className="font-mono font-bold text-text-primary block">Protect Production</span>
                  <p className="text-[11px] text-text-secondary font-sans leading-tight mt-0.5">
                    Requires admin role or explicit grants for developers to push or overwrite secrets.
                  </p>
                </label>
              </div>
            </div>
          </div>

          {/* Section 3: Add Collaborators */}
          <div className="space-y-4 pb-6 border-b border-border-primary/60">
            <div className="flex items-center justify-between">
              <label className="block font-mono text-xs font-bold uppercase tracking-wider text-text-primary">
                3. Invite Collaborators &amp; Teammates
              </label>
              <span className="text-[11px] font-mono text-text-muted lowercase">
                optional
              </span>
            </div>
            <p className="text-[11px] text-text-secondary font-sans leading-tight">
              Add your team now or later. Collaborators can initialize and pull environment secrets straight to their terminal.
            </p>

            {/* Collaborator input row */}
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  value={collabEmail}
                  onChange={(e) => {
                    setCollabEmail(e.target.value);
                    if (collabError) setCollabError(null);
                  }}
                  placeholder="collaborator@company.com"
                  className="flex-1 bg-bg-primary border border-border-primary px-3 py-2 text-xs font-mono text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary pixel-corners"
                />
                <select
                  value={collabRole}
                  onChange={(e) => setCollabRole(e.target.value as any)}
                  className="bg-bg-primary border border-border-primary px-3 py-2 text-xs font-mono font-bold text-text-primary focus:outline-none focus:border-brand-primary pixel-corners cursor-pointer"
                >
                  <option value="DEVELOPER">DEVELOPER (Pull/Push)</option>
                  <option value="ADMIN">ADMIN (Full Access)</option>
                  <option value="VIEWER">VIEWER (Read-Only)</option>
                </select>
                <button
                  type="button"
                  onClick={handleAddCollaborator}
                  className="bg-bg-secondary hover:bg-bg-elevated text-text-primary font-mono text-xs font-bold px-4 py-2 border border-border-primary pixel-corners cursor-pointer shrink-0 transition-colors"
                >
                  + Add Member
                </button>
              </div>

              {collabError && (
                <p className="text-[11px] font-mono text-red-500">{collabError}</p>
              )}
            </div>

            {/* Collaborators list */}
            {collaborators.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="font-mono text-[10px] font-bold text-text-secondary uppercase">
                  Pending Invitations ({collaborators.length}):
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {collaborators.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between bg-bg-primary border border-border-primary px-3 py-2 pixel-corners text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-brand-primary shrink-0" />
                        <span className="font-mono text-text-primary truncate">{c.email}</span>
                        <span className="font-mono text-[10px] font-bold bg-brand-soft text-brand-dark px-1.5 py-0.5 border border-brand-primary/20 shrink-0">
                          {c.role}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCollaborator(c.id)}
                        className="font-mono text-text-muted hover:text-red-500 font-bold text-sm cursor-pointer ml-2"
                        title="Remove"
                      >
                        &times;
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Submission and Next Step Notice */}
          <div className="space-y-4 pt-1">
            <div className="bg-brand-soft/20 border border-brand-primary/20 p-3.5 pixel-corners flex items-start gap-3">
              <svg className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div className="text-xs font-sans text-text-secondary leading-relaxed">
                <strong className="text-text-primary font-mono uppercase">What happens next:</strong> After creating your vault, you will receive step-by-step CLI commands to initialize your codebase and push your <code className="font-mono font-bold text-text-primary">.env</code> directly into the cloud vault.
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Link
                href="/dashboard"
                className="font-mono text-xs font-bold uppercase text-text-secondary hover:text-text-primary px-4 py-2.5 transition-colors"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={loading || !name.trim()}
                className="bg-text-primary text-bg-primary hover:bg-brand-primary hover:text-white font-mono text-xs font-bold uppercase px-6 py-2.5 border-brutal shadow-brutal active:translate-y-0.5 active:shadow-none transition-all pixel-corners disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
              >
                {loading ? (
                  <>
                    <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    Creating Vault...
                  </>
                ) : (
                  <>Create Project Vault &rarr;</>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* CLI Alternative Card */}
      <div className="border-brutal bg-bg-surface shadow-brutal p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 pixel-corners">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-8 h-8 bg-brand-soft border border-brand-primary/30 flex items-center justify-center shrink-0 pixel-corners">
            <svg className="w-4 h-4 text-brand-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold uppercase text-text-primary text-xs tracking-tight">CLI Terminal Alternative</p>
            <p className="text-[11px] text-text-secondary leading-tight font-sans">
              Prefer terminal? Create and link vaults directly using the CLI:
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <code className="text-xs text-brand-dark font-mono bg-brand-soft border border-brand-primary/20 px-2.5 py-1 pixel-corners select-all">
            cloak-env project create
          </code>
        </div>
      </div>
    </div>
  );
}
