"use client";

import { useState } from "react";
import { ArrowRight, Check, Copy, Lock } from "lucide-react";
import { Reveal, SectionLabel } from "./Reveal";

interface EnvConfig {
  id: string;
  name: string;
  slug: string;
  lease: string;
  scope: string;
  rbac: string;
  command: string;
  secrets: { key: string; value: string; note: string }[];
  guarantees: string[];
  isProtected?: boolean;
}

const ENVIRONMENTS: EnvConfig[] = [
  {
    id: "dev",
    name: "Development",
    slug: "branch-pr#42",
    lease: "Ephemeral",
    scope: "Local & feature branches",
    rbac: "Developer R/W",
    command: "cloak-env pull -e dev",
    secrets: [
      { key: "DATABASE_URL", value: "postgres://dev:••••@local.db", note: "Branch replica" },
      { key: "STRIPE_KEY", value: "sk_test_51M••••mock", note: "Sandbox" },
      { key: "JWT_SECRET", value: "dev_ephemeral_••••", note: "Auto-expiring" },
    ],
    guarantees: [
      "Zero plaintext in git history",
      "Leases expire on branch merge",
      "0% blast radius to prod",
    ],
  },
  {
    id: "staging",
    name: "Staging",
    slug: "staging.internal",
    lease: "CI / 90d TTL",
    scope: "Pipelines & review apps",
    rbac: "Read-only service",
    command: "cloak-env run -e staging -- npm test",
    secrets: [
      { key: "DATABASE_URL", value: "postgres://stage:••••@aurora", note: "Read replica" },
      { key: "STRIPE_KEY", value: "sk_test_live_••••", note: "Shared stage" },
      { key: "JWT_SECRET", value: "stage_preflight_••••", note: "7d rotation" },
    ],
    guarantees: [
      "Scoped tokens (90-day max TTL)",
      "Automated drift checks in CI",
      "Isolated network perimeter",
    ],
  },
  {
    id: "production",
    name: "Production",
    slug: "production.vault",
    lease: "Protected",
    scope: "Cloud K8s & serverless",
    rbac: "OWNER / ADMIN dual-sign",
    command: "cloak-env env protect -e prod --strict",
    isProtected: true,
    secrets: [
      { key: "DATABASE_URL", value: "postgres://prod:••••@primary", note: "AAD-bound" },
      { key: "STRIPE_KEY", value: "sk_live_51M••••prod", note: "KEK wrapped" },
      { key: "JWT_SECRET", value: "prod_rsa4096_••••", note: "No web view" },
    ],
    guarantees: [
      "AAD binding blocks row swaps",
      "HMAC-chained audit ledger",
      "Overwrite lock enforced",
    ],
  },
];

export function EnvironmentPerimeter() {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopy = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 2000);
  };

  return (
    <section className="mx-auto max-w-[1120px] px-6 py-24 md:py-36">
      {/* ── Section Header ────────────────────────────────────────────── */}
      <Reveal>
        <SectionLabel>Environments</SectionLabel>
        <h2 className="section-title mt-6">
          Environments isolated. Zero secret drift.
        </h2>
        <p className="mt-4 max-w-2xl text-base text-[#8A8A8F] leading-relaxed">
          Cloak enforces strict cryptographic perimeters across your deployment lifecycle.
          Development, staging, and production remain strictly isolated with tamper-evident audit trails.
        </p>
      </Reveal>

      {/* ── 3 Environment Tables ──────────────────────────────────────── */}
      <div className="mt-14 grid grid-cols-1 lg:grid-cols-3 gap-px rounded-lg border border-white/[.08] bg-white/[.08] overflow-hidden">
        {ENVIRONMENTS.map((env, i) => (
          <Reveal
            key={env.id}
            delay={i * 0.06}
            className={`relative flex flex-col justify-between bg-[#0A0A0B] font-mono ${
              env.isProtected ? "bg-[#0B0F0D]" : ""
            }`}
          >
            {/* Crisp 1px top accent for Production */}
            {env.isProtected && (
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[#7CFFB2]/70" />
            )}

            <div>
              {/* Table Header */}
              <div className="flex items-start justify-between gap-3 border-b border-white/[.08] px-5 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[13px] font-medium tracking-tight text-[#EDEDED] font-sans">
                      {env.name}
                    </h3>
                    {env.isProtected && (
                      <Lock className="w-3 h-3 text-[#7CFFB2] shrink-0" />
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#8A8A8F] truncate">
                    {env.slug}
                  </p>
                </div>

                <span
                  className={`shrink-0 rounded-[4px] border px-2 py-0.5 text-[10px] uppercase tracking-[.08em] ${
                    env.isProtected
                      ? "border-[#7CFFB2]/30 bg-[#7CFFB2]/10 text-[#7CFFB2]"
                      : "border-white/[.08] bg-white/[.03] text-[#8A8A8F]"
                  }`}
                >
                  {env.lease}
                </span>
              </div>

              {/* Metadata Strip */}
              <div className="grid grid-cols-2 divide-x divide-white/[.06] border-b border-white/[.08] text-[11px]">
                <div className="px-5 py-2.5">
                  <span className="block text-[9px] uppercase tracking-[.12em] text-[#8A8A8F]/80">
                    Scope
                  </span>
                  <span className="mt-0.5 block text-[#EDEDED]/90 truncate" title={env.scope}>
                    {env.scope}
                  </span>
                </div>
                <div className="px-5 py-2.5">
                  <span className="block text-[9px] uppercase tracking-[.12em] text-[#8A8A8F]/80">
                    Access
                  </span>
                  <span className="mt-0.5 block text-[#EDEDED]/90 truncate" title={env.rbac}>
                    {env.rbac}
                  </span>
                </div>
              </div>

              {/* Secrets Table */}
              <div className="w-full text-[11px]">
                <div className="grid grid-cols-[1fr_auto] items-center border-b border-white/[.06] px-5 py-2 text-[9px] uppercase tracking-[.14em] text-[#8A8A8F]/70">
                  <span>Key / Ciphertext</span>
                  <span>Binding</span>
                </div>
                <div className="divide-y divide-white/[.06]">
                  {env.secrets.map((sec) => (
                    <div
                      key={sec.key}
                      className="grid grid-cols-[1fr_auto] items-baseline gap-3 px-5 py-2.5 transition-colors hover:bg-white/[.02]"
                    >
                      <div className="min-w-0">
                        <div className="text-[#EDEDED] font-medium truncate">
                          {sec.key}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#8A8A8F] truncate">
                          {sec.value}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-[10px] ${
                          env.isProtected ? "text-[#7CFFB2]/90" : "text-[#8A8A8F]"
                        }`}
                      >
                        {sec.note}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Guarantees */}
              <div className="border-t border-white/[.08] px-5 py-3.5 space-y-1.5">
                {env.guarantees.map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-2 text-[11px] text-[#8A8A8F] font-sans"
                  >
                    <span
                      className={`h-1 w-1 rounded-full shrink-0 ${
                        env.isProtected ? "bg-[#7CFFB2]" : "bg-[#8A8A8F]/60"
                      }`}
                    />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Command Footer */}
            <div className="border-t border-white/[.08] bg-black/30 px-5 py-3">
              <button
                type="button"
                onClick={() => handleCopy(env.command)}
                className="w-full flex items-center justify-between gap-2 text-left text-[11px] text-[#8A8A8F] hover:text-[#EDEDED] transition-colors cursor-pointer group"
              >
                <span className="truncate text-[#EDEDED]/90 group-hover:text-[#EDEDED]">
                  <span className="text-[#7CFFB2] select-none">$ </span>
                  {env.command}
                </span>
                {copiedCmd === env.command ? (
                  <Check className="w-3.5 h-3.5 text-[#7CFFB2] shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#8A8A8F] group-hover:text-[#EDEDED] shrink-0" />
                )}
              </button>
            </div>
          </Reveal>
        ))}
      </div>

      {/* ── Bottom Anti-Drift Architecture Strip ───────────────────────── */}
      <Reveal delay={0.2} className="mt-6 rounded-lg border border-white/[.08] bg-white/[.015] px-6 py-5 font-mono">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1 max-w-xl">
            <span className="text-[10px] uppercase tracking-[.18em] text-[#7CFFB2]">
              Cryptographic Anti-Drift Pipeline
            </span>
            <p className="text-sm font-medium text-[#EDEDED] font-sans">
              AAD Ciphertext Binding Prevents Cross-Environment Transplants
            </p>
            <p className="text-xs text-[#8A8A8F] leading-relaxed font-sans">
              Every ciphertext is cryptographically bound to its project, environment ID, and version.
              A staging ciphertext cannot be injected into production—the AES-256-GCM auth tag verification fails immediately.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-[11px] shrink-0">
            <span className="rounded-[4px] border border-white/[.08] bg-white/[.03] px-3 py-1.5 text-[#8A8A8F]">
              Branch PR
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#8A8A8F]/60" />
            <span className="rounded-[4px] border border-white/[.08] bg-white/[.03] px-3 py-1.5 text-[#EDEDED]">
              Staging CI
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#8A8A8F]/60" />
            <span className="rounded-[4px] border border-[#7CFFB2]/30 bg-[#7CFFB2]/10 px-3 py-1.5 text-[#7CFFB2]">
              Production Locked
            </span>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
