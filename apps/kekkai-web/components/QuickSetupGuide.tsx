"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CopyCliButton } from "./CopyCliButton";
import { copyToClipboard } from "./copy-utils";

interface Environment {
  id: string;
  name: string;
  protected?: boolean;
  secretCount?: number;
}

interface InviteItem {
  id: string;
  email: string;
  role: string;
  token?: string;
  status: string;
  expiresAt?: string;
}

interface QuickSetupGuideProps {
  project: {
    id: string;
    name: string;
    slug: string;
    createdAt?: string;
  };
  environments: Environment[];
  invites?: InviteItem[];
}

export function QuickSetupGuide({
  project,
  environments,
  invites = [],
}: QuickSetupGuideProps) {
  const [cliBinary, setCliBinary] = useState<"cloak-env" | "kekkai" | "npx">("cloak-env");
  const [urlMode, setUrlMode] = useState<"command" | "url">("command");
  const [copiedAllBlock, setCopiedAllBlock] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"new" | "existing" | "collaborator" | "cicd">("new");

  const slug = project.slug || project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const firstEnv = environments[0]?.name || "development";
  const firstEnvId = environments[0]?.id || "";

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const projectUrl = `${origin}/dashboard/projects/${slug}`;

  // Helper for prefixing command
  const cmd = (command: string) => {
    if (cliBinary === "npx") {
      return `npx cloak-env ${command}`;
    }
    return `${cliBinary} ${command}`;
  };

  // Snippets
  const newProjectCommands = [
    cliBinary === "npx" ? "# (npx does not require global install)" : `npm install -g ${cliBinary}`,
    `${cmd("auth login")}`,
    `echo "APP_ENV=${firstEnv}" >> .env`,
    `echo "PORT=3000" >> .env`,
    `${cmd(`init ${projectUrl}`)}`,
    `${cmd("push")}`,
    `${cmd("run -- npm run dev")}`,
  ];

  const existingProjectCommands = [
    `# 1. In your existing codebase root (use URL or slug):`,
    `${cmd(`init ${projectUrl}`)}`,
    `# 2. Push your existing .env to the vault (verified by account password):`,
    `${cmd("push")}`,
    `# 3. Check status & drift:`,
    `${cmd("status")}`,
  ];

  const collaboratorCommands = [
    `# 1. Authenticate with your Cloak account:`,
    `${cmd("auth login")}`,
    `# 2. Link repository:`,
    `${cmd(`init ${projectUrl}`)}`,
    `# 3. Pull vault secrets into local .env:`,
    `${cmd("pull")}`,
    `# 4. Or run directly without touching disk:`,
    `${cmd("run -- npm run dev")}`,
  ];

  const cicdSnippet = `# GitHub Actions Workflow (.github/workflows/deploy.yml)
- name: Pull Secrets via Cloak
  env:
    CLOAK_ENV_TOKEN: \${{ secrets.CLOAK_ENV_TOKEN }}
  run: |
    npx cloak-env pull --env production
    npm run build`;

  const nextSdkSnippet = `// instrumentation.ts
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.CLOAK_ENV_TOKEN) {
    const { loadCloakEnv } = await import("@cloak-env/sdk");
    await loadCloakEnv();
  }
}`;

  const handleCopyFullBlock = async (text: string, blockId: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedAllBlock(blockId);
      setTimeout(() => setCopiedAllBlock(null), 2000);
    }
  };

  const handleCopyInviteLink = async (invite: InviteItem) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const inviteUrl = invite.token ? `${origin}/invite/${invite.token}` : `${origin}/dashboard`;
    const ok = await copyToClipboard(inviteUrl);
    if (ok) {
      setCopiedInviteId(invite.id);
      setTimeout(() => setCopiedInviteId(null), 2000);
    }
  };

  const quickInitCommand = cmd(`init ${projectUrl}`);

  return (
    <div className="border-brutal bg-bg-surface shadow-brutal pixel-corners overflow-hidden">
      {/* GitHub-style Window Header */}
      <div className="h-9 bg-bg-secondary border-b border-border-primary flex items-center justify-between px-3 md:px-4">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
          <div className="w-2.5 h-2.5 rounded-full bg-border-primary" />
          <span className="font-mono text-[11px] text-text-muted ml-1">
            quick-setup // {slug}
          </span>
        </div>

        {/* Binary Switcher */}
        <div className="flex items-center gap-1 bg-bg-primary border border-border-primary p-0.5 pixel-corners">
          {(["cloak-env", "kekkai", "npx"] as const).map((bin) => (
            <button
              key={bin}
              type="button"
              onClick={() => setCliBinary(bin)}
              className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 pixel-corners transition-all cursor-pointer ${
                cliBinary === bin
                  ? "bg-brand-soft text-brand-dark border border-brand-primary/30"
                  : "text-text-muted hover:text-text-primary"
              }`}
            >
              {bin}
            </button>
          ))}
        </div>
      </div>

      {/* GitHub Quick Setup Banner */}
      <div className="p-4 md:p-6 border-b border-border-primary bg-bg-secondary/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-brand-dark bg-brand-soft px-2 py-0.5 border border-brand-primary/20 uppercase mb-2">
              <span className="w-1.5 h-1.5 bg-brand-primary" />
              QUICK SETUP &mdash; REPOSITORY CONNECT
            </div>
            <h2 className="text-lg md:text-xl font-display font-extrabold uppercase text-text-primary">
              Initialize &amp; Connect Your Codebase
            </h2>
            <p className="text-text-secondary text-xs sm:text-sm font-sans mt-0.5 max-w-2xl leading-relaxed">
              Connect your local repository to this vault. Use <code className="font-mono text-text-primary font-bold">init</code> to link and <code className="font-mono text-text-primary font-bold">push</code> to upload your environment variables.
            </p>
          </div>

          {/* Quick link button for web secret creation */}
          {firstEnvId && (
            <div className="shrink-0 flex items-center gap-2">
              <Link
                href={`/dashboard/projects/${project.id}/environments/${firstEnvId}/secrets`}
                className="font-mono text-xs font-bold uppercase px-3 py-1.5 border border-border-primary bg-bg-surface hover:bg-bg-primary text-text-secondary hover:text-text-primary pixel-corners transition-all"
              >
                + Add Secret via Web
              </Link>
            </div>
          )}
        </div>

        {/* GitHub-like URL Box */}
        <div className="mt-4 pt-4 border-t border-border-primary/60 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold uppercase text-text-secondary tracking-wider">
              Quick Connect to Local Codebase
            </span>
            <div className="flex items-center gap-1 bg-bg-primary border border-border-primary p-0.5 pixel-corners">
              <button
                type="button"
                onClick={() => setUrlMode("command")}
                className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 pixel-corners transition-all cursor-pointer ${
                  urlMode === "command"
                    ? "bg-brand-soft text-brand-dark border border-brand-primary/30"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                CLI Command
              </button>
              <button
                type="button"
                onClick={() => setUrlMode("url")}
                className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 pixel-corners transition-all cursor-pointer ${
                  urlMode === "url"
                    ? "bg-brand-soft text-brand-dark border border-brand-primary/30"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                Project URL
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex items-center bg-bg-primary border border-border-primary px-3 py-2 flex-1 pixel-corners gap-2 overflow-hidden">
              <span className="font-mono text-[11px] text-text-muted select-none shrink-0">
                {urlMode === "command" ? "$" : "URL"}
              </span>
              <code className="font-mono text-xs text-text-primary select-all truncate">
                {urlMode === "command" ? quickInitCommand : projectUrl}
              </code>
            </div>
            <button
              type="button"
              onClick={() => handleCopyFullBlock(urlMode === "command" ? quickInitCommand : projectUrl, "quick-init")}
              className="font-mono text-xs font-bold uppercase px-4 py-2 bg-text-primary text-bg-primary hover:bg-brand-primary hover:text-white border-brutal shadow-brutal active:translate-y-0.5 active:shadow-none transition-all pixel-corners shrink-0 cursor-pointer flex items-center justify-center gap-1.5"
            >
              {copiedAllBlock === "quick-init" ? (
                <>
                  <svg className="w-3.5 h-3.5 text-emerald-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                  Copied!
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  {urlMode === "command" ? "Copy Link Command" : "Copy Project URL"}
                </>
              )}
            </button>
          </div>
          <p className="text-[11px] font-sans text-text-muted">
            Run this in your local project terminal. You can pass either the full command or just the Project URL to <code className="font-mono text-text-primary font-bold">cloak-env init</code>. Before adding secrets to the vault, Cloak will securely verify your account password.
          </p>
        </div>
      </div>

      {/* Navigation Tabs (GitHub-style options) */}
      <div className="flex border-b border-border-primary bg-bg-secondary/20 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab("new")}
          className={`px-4 py-2.5 font-mono text-xs font-bold uppercase border-r border-border-primary transition-all whitespace-nowrap cursor-pointer flex items-center gap-2 ${
            activeTab === "new"
              ? "bg-bg-surface text-brand-dark border-b-2 border-b-brand-primary"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-brand-primary" />
          Create New / Start from scratch
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("existing")}
          className={`px-4 py-2.5 font-mono text-xs font-bold uppercase border-r border-border-primary transition-all whitespace-nowrap cursor-pointer flex items-center gap-2 ${
            activeTab === "existing"
              ? "bg-bg-surface text-brand-dark border-b-2 border-b-brand-primary"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-accent-orange" />
          Push Existing .env Codebase
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("collaborator")}
          className={`px-4 py-2.5 font-mono text-xs font-bold uppercase border-r border-border-primary transition-all whitespace-nowrap cursor-pointer flex items-center gap-2 ${
            activeTab === "collaborator"
              ? "bg-bg-surface text-brand-dark border-b-2 border-b-brand-primary"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          Teammate / Clone &amp; Pull
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("cicd")}
          className={`px-4 py-2.5 font-mono text-xs font-bold uppercase transition-all whitespace-nowrap cursor-pointer flex items-center gap-2 ${
            activeTab === "cicd"
              ? "bg-bg-surface text-brand-dark border-b-2 border-b-brand-primary"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-blue-500" />
          CI/CD &amp; GitHub Actions
        </button>
      </div>

      {/* Tab 1: Create a new project / start from scratch */}
      {activeTab === "new" && (
        <div className="p-4 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-text-primary flex items-center gap-2">
              <span className="text-text-muted">&hellip;or</span> create a new local environment on the command line
            </h3>
            <button
              type="button"
              onClick={() => handleCopyFullBlock(newProjectCommands.filter((c) => !c.startsWith("#")).join("\n"), "tab-new")}
              className="text-xs font-mono font-bold uppercase text-brand-dark bg-brand-soft hover:bg-brand-primary hover:text-white px-2.5 py-1 border border-brand-primary/20 pixel-corners transition-all cursor-pointer flex items-center gap-1.5"
            >
              {copiedAllBlock === "tab-new" ? "Copied All!" : "Copy all commands"}
            </button>
          </div>

          <div className="bg-bg-primary border border-border-primary p-4 pixel-corners space-y-2 font-mono text-xs">
            <div className="flex items-center justify-between text-text-muted text-[11px] pb-2 border-b border-border-primary/40">
              <span># Initialize empty project and push to cloud vault</span>
              <span className="uppercase text-[10px] text-brand-dark bg-brand-soft px-1.5 py-0.5 border border-brand-primary/20">
                terminal
              </span>
            </div>

            {newProjectCommands.map((command, idx) => (
              <div key={idx} className="flex items-center justify-between group py-1 hover:bg-bg-secondary/40 px-1 -mx-1 transition-colors">
                <div className="flex items-center gap-2 overflow-hidden">
                  <span className="text-text-muted select-none w-4 shrink-0 text-right">
                    {command.startsWith("#") ? "#" : "$"}
                  </span>
                  <span className={command.startsWith("#") ? "text-text-muted italic" : "text-text-primary select-all"}>
                    {command}
                  </span>
                </div>
                {!command.startsWith("#") && (
                  <CopyCliButton command={command} label="Copy" variant="compact" />
                )}
              </div>
            ))}
          </div>

          {/* GitHub Comparison Callout */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs font-sans">
            <div className="bg-bg-secondary/30 border border-border-primary/60 p-3 pixel-corners">
              <span className="font-mono text-[10px] uppercase font-bold text-brand-dark block mb-1">1. Link Repository</span>
              <p className="text-text-secondary text-[11px]">
                Like <code className="font-mono text-text-primary">git remote add</code>, links your folder to the vault and secures <code className="font-mono text-text-primary">.gitignore</code>.
              </p>
            </div>
            <div className="bg-bg-secondary/30 border border-border-primary/60 p-3 pixel-corners">
              <span className="font-mono text-[10px] uppercase font-bold text-brand-dark block mb-1">2. Push Secrets</span>
              <p className="text-text-secondary text-[11px]">
                Like <code className="font-mono text-text-primary">git push</code>, encrypts your <code className="font-mono text-text-primary">.env</code> with AES-256-GCM and stores in the cloud vault.
              </p>
            </div>
            <div className="bg-bg-secondary/30 border border-border-primary/60 p-3 pixel-corners">
              <span className="font-mono text-[10px] uppercase font-bold text-brand-dark block mb-1">3. Run Securely</span>
              <p className="text-text-secondary text-[11px]">
                <code className="font-mono text-text-primary">cloak-env run</code> injects decrypted secrets straight into memory. Zero plaintext secrets on disk.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Push an existing codebase with .env */}
      {activeTab === "existing" && (
        <div className="p-4 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-text-primary flex items-center gap-2">
              <span className="text-text-muted">&hellip;or</span> push an existing .env repository from the command line
            </h3>
            <button
              type="button"
              onClick={() => handleCopyFullBlock(existingProjectCommands.filter((c) => !c.startsWith("#")).join("\n"), "tab-existing")}
              className="text-xs font-mono font-bold uppercase text-brand-dark bg-brand-soft hover:bg-brand-primary hover:text-white px-2.5 py-1 border border-brand-primary/20 pixel-corners transition-all cursor-pointer flex items-center gap-1.5"
            >
              {copiedAllBlock === "tab-existing" ? "Copied All!" : "Copy all commands"}
            </button>
          </div>

          <div className="bg-bg-primary border border-border-primary p-4 pixel-corners space-y-2 font-mono text-xs">
            {existingProjectCommands.map((command, idx) => (
              <div key={idx} className="flex items-center justify-between group py-1 hover:bg-bg-secondary/40 px-1 -mx-1 transition-colors">
                <div className="flex items-center gap-2 overflow-hidden">
                  <span className="text-text-muted select-none w-4 shrink-0 text-right">
                    {command.startsWith("#") ? "#" : "$"}
                  </span>
                  <span className={command.startsWith("#") ? "text-text-muted italic" : "text-text-primary select-all"}>
                    {command}
                  </span>
                </div>
                {!command.startsWith("#") && (
                  <CopyCliButton command={command} label="Copy" variant="compact" />
                )}
              </div>
            ))}
          </div>

          <p className="text-[11px] text-text-secondary font-sans leading-relaxed">
            Running <code className="font-mono text-text-primary font-bold">{cmd("push")}</code> will automatically inspect your local <code className="font-mono text-text-primary">.env</code>, present an interactive diff preview, encrypt the values with envelope encryption, and audit-log the upload.
          </p>
        </div>
      )}

      {/* Tab 3: Teammate / Collaborator setup */}
      {activeTab === "collaborator" && (
        <div className="p-4 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-text-primary flex items-center gap-2">
              <span className="text-text-muted">&hellip;or</span> onboarding a collaborator (pull secrets)
            </h3>
            <button
              type="button"
              onClick={() => handleCopyFullBlock(collaboratorCommands.filter((c) => !c.startsWith("#")).join("\n"), "tab-collab")}
              className="text-xs font-mono font-bold uppercase text-brand-dark bg-brand-soft hover:bg-brand-primary hover:text-white px-2.5 py-1 border border-brand-primary/20 pixel-corners transition-all cursor-pointer flex items-center gap-1.5"
            >
              {copiedAllBlock === "tab-collab" ? "Copied All!" : "Copy all commands"}
            </button>
          </div>

          <div className="bg-bg-primary border border-border-primary p-4 pixel-corners space-y-2 font-mono text-xs">
            {collaboratorCommands.map((command, idx) => (
              <div key={idx} className="flex items-center justify-between group py-1 hover:bg-bg-secondary/40 px-1 -mx-1 transition-colors">
                <div className="flex items-center gap-2 overflow-hidden">
                  <span className="text-text-muted select-none w-4 shrink-0 text-right">
                    {command.startsWith("#") ? "#" : "$"}
                  </span>
                  <span className={command.startsWith("#") ? "text-text-muted italic" : "text-text-primary select-all"}>
                    {command}
                  </span>
                </div>
                {!command.startsWith("#") && (
                  <CopyCliButton command={command} label="Copy" variant="compact" />
                )}
              </div>
            ))}
          </div>

          <p className="text-[11px] text-text-secondary font-sans leading-relaxed">
            Teammates with <span className="font-mono font-bold text-text-primary">DEVELOPER</span> role can immediately pull non-protected environments to set up their local dev machine in seconds.
          </p>
        </div>
      )}

      {/* Tab 4: CI/CD & Service Tokens */}
      {activeTab === "cicd" && (
        <div className="p-4 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-text-primary">
              Automated CI/CD Pipelines (GitHub Actions / GitLab)
            </h3>
            <button
              type="button"
              onClick={() => handleCopyFullBlock(cicdSnippet, "tab-cicd")}
              className="text-xs font-mono font-bold uppercase text-brand-dark bg-brand-soft hover:bg-brand-primary hover:text-white px-2.5 py-1 border border-brand-primary/20 pixel-corners transition-all cursor-pointer flex items-center gap-1.5"
            >
              {copiedAllBlock === "tab-cicd" ? "Copied YAML!" : "Copy YAML"}
            </button>
          </div>

          <pre className="bg-bg-primary border border-border-primary p-4 pixel-corners font-mono text-xs text-text-primary overflow-x-auto select-all leading-relaxed">
            {cicdSnippet}
          </pre>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-text-primary">
                Vercel / Next.js runtime secrets
              </h3>
              <CopyCliButton command={nextSdkSnippet} label="Copy" variant="compact" />
            </div>
            <p className="text-xs text-text-secondary leading-relaxed">
              Run <code className="font-mono text-text-primary">npm install @cloak-env/sdk</code>,
              add your service token as <code className="font-mono text-text-primary">CLOAK_ENV_TOKEN</code> in
              Vercel, and add this file at the project root or in <code className="font-mono text-text-primary">src/</code>.
            </p>
            <pre className="bg-bg-primary border border-border-primary p-4 pixel-corners font-mono text-xs text-text-primary overflow-x-auto select-all leading-relaxed">
              {nextSdkSnippet}
            </pre>
          </div>

          <div className="flex items-center justify-between bg-bg-secondary/40 border border-border-primary p-3 pixel-corners text-xs">
            <span className="text-text-secondary font-sans">
              Need a read-only service token for production runners?
            </span>
            <Link
              href={`/dashboard/projects/${project.id}/settings/tokens`}
              className="font-mono text-xs font-bold text-brand-dark hover:underline flex items-center gap-1"
            >
              Generate Service Token &rarr;
            </Link>
          </div>
        </div>
      )}

      {/* Pending Collaborators & Direct Share Links (If Invites were sent) */}
      {invites && invites.length > 0 && (
        <div className="p-4 md:p-6 border-t border-border-primary bg-bg-secondary/20 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-text-primary">
                Pending Collaborator Invitations ({invites.length})
              </span>
              <span className="text-[10px] font-mono bg-brand-soft text-brand-dark px-1.5 py-0.5 border border-brand-primary/20">
                Shareable Links
              </span>
            </div>
            <Link
              href={`/dashboard/projects/${project.id}/settings/members`}
              className="font-mono text-xs text-brand-dark hover:underline"
            >
              Manage Members &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {invites.map((invite) => (
              <div
                key={invite.id}
                className="bg-bg-surface border border-border-primary p-3 pixel-corners flex items-center justify-between text-xs gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                    <span className="font-mono font-bold text-text-primary truncate">{invite.email}</span>
                  </div>
                  <span className="font-mono text-[10px] text-text-muted uppercase">
                    Role: {invite.role} &bull; {invite.status}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopyInviteLink(invite)}
                  className="font-mono text-[11px] font-bold uppercase px-2.5 py-1 bg-bg-primary hover:bg-brand-soft border border-border-primary hover:border-brand-primary/30 text-text-primary hover:text-brand-dark pixel-corners transition-all shrink-0 cursor-pointer"
                >
                  {copiedInviteId === invite.id ? "Copied!" : "Copy Link"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Terminal Mockup Preview Footer */}
      <div className="p-4 md:p-6 border-t border-border-primary bg-bg-primary font-mono text-xs space-y-2">
        <div className="flex items-center justify-between text-[11px] text-text-muted pb-1 border-b border-border-primary/40">
          <span className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Terminal Live Sync Preview
          </span>
          <span>Zero Plaintext Disk Leakage</span>
        </div>
        <div className="text-text-muted text-[11px] space-y-0.5 leading-relaxed">
          <p><span className="text-emerald-500">$</span> {quickInitCommand}</p>
          <p className="text-emerald-400 font-bold">&check; Linked to {project.name} / {firstEnv}</p>
          <p className="text-text-muted">  Config saved to .cloak-env/config.json</p>
          <p className="text-text-muted">  Safeguard: verified .gitignore contains .env and .cloak-env/</p>
          <p><span className="text-emerald-500">$</span> {cmd("push")}</p>
          <p className="text-emerald-400 font-bold">&check; Secrets encrypted (AES-256-GCM) and synced to vault.</p>
        </div>
      </div>
    </div>
  );
}

export default QuickSetupGuide;
