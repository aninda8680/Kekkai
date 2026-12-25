"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Check, Lock, Play, RefreshCw, Shield, Zap } from "lucide-react";
import { ProviderMark } from "@/components/ProviderMark";
import { Reveal, SectionLabel } from "./Reveal";
import { useReducedMotion } from "./useReducedMotion";

type TargetProvider = "vercel" | "render" | "both";
type EnvKey = "production" | "staging";

const ENV_DATA: Record<
  EnvKey,
  {
    label: string;
    protectedLabel: string;
    keys: { key: string; version: string; badge?: string }[];
    vercelProject: string;
    vercelTargets: string[];
    renderService: string;
  }
> = {
  production: {
    label: "production",
    protectedLabel: "Protected · AAD-bound",
    keys: [
      { key: "DATABASE_URL", version: "v12", badge: "rotated" },
      { key: "STRIPE_SECRET_KEY", version: "v8" },
      { key: "WEBHOOK_SIGNING_KEY", version: "v5", badge: "updated" },
    ],
    vercelProject: "prj_kekkai_web",
    vercelTargets: ["production"],
    renderService: "srv-c9q2k48cloakprod",
  },
  staging: {
    label: "staging",
    protectedLabel: "Auto-sync · CI preview",
    keys: [
      { key: "DATABASE_URL", version: "v19", badge: "updated" },
      { key: "STRIPE_SECRET_KEY", version: "v4" },
      { key: "REDIS_URL", version: "v7" },
    ],
    vercelProject: "prj_kekkai_stage",
    vercelTargets: ["preview", "development"],
    renderService: "srv-c9q2k48cloakstage",
  },
};

const RELAY_STEPS = [
  "Unwrap project DEK",
  "Verify bridge AAD",
  "Acquire 90s sync lease",
  "Push encrypted batch",
  "Zero DEK & write audit",
];

export function CloudBridgesShowcase() {
  const reducedMotion = useReducedMotion();
  const [provider, setProvider] = useState<TargetProvider>("both");
  const [envKey, setEnvKey] = useState<EnvKey>("production");
  const [relayPhase, setRelayPhase] = useState<"idle" | "relaying" | "synced">("synced");
  const [activeStep, setActiveStep] = useState<number>(RELAY_STEPS.length - 1);
  const [pushCount, setPushCount] = useState<number>(1);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  function clearRelayTimers() {
    for (const timer of timersRef.current) clearTimeout(timer);
    timersRef.current = [];
  }

  useEffect(() => {
    return () => clearRelayTimers();
  }, []);

  function triggerSimulatedPush(nextEnv: EnvKey = envKey) {
    clearRelayTimers();
    setEnvKey(nextEnv);
    setRelayPhase("relaying");
    setActiveStep(0);

    if (reducedMotion) {
      setActiveStep(RELAY_STEPS.length - 1);
      setRelayPhase("synced");
      setPushCount((count) => count + 1);
      return;
    }

    RELAY_STEPS.forEach((_, idx) => {
      const timer = setTimeout(() => {
        setActiveStep(idx);
        if (idx === RELAY_STEPS.length - 1) {
          setRelayPhase("synced");
          setPushCount((count) => count + 1);
        }
      }, idx * 240);
      timersRef.current.push(timer);
    });
  }

  const env = ENV_DATA[envKey];
  const showVercel = provider === "vercel" || provider === "both";
  const showRender = provider === "render" || provider === "both";
  const isRelaying = relayPhase === "relaying";

  return (
    <section id="bridges" className="mx-auto max-w-[1120px] px-6 py-24 md:py-36 scroll-mt-16">
      <Reveal>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <SectionLabel>Cloud Bridges</SectionLabel>
            <h2 className="section-title mt-6">
              Push once. Vercel &amp; Render stay in sync.
            </h2>
            <p className="mt-4 max-w-2xl text-base text-[#8A8A8F] leading-relaxed">
              Seal scoped provider credentials inside your Cloak vault. Every{" "}
              <code className="font-mono text-sm text-[#EDEDED]">cloak-env push</code>{" "}
              or version rollback relays updated secrets straight to your cloud runtimes—without
              storing plaintext tokens or leaving drift behind.
            </p>
          </div>
          <Link
            href="/register"
            className="action-ghost font-mono text-xs shrink-0 self-start md:self-auto"
          >
            Connect a bridge <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </Reveal>

      <Reveal delay={0.08}>
        <div className="mt-12 rounded-lg border border-white/[.08] bg-[#0B0C0D] overflow-hidden font-mono">
          {/* Interactive Simulator Header */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[.08] bg-white/[.02] px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] uppercase tracking-[.14em] text-[#8A8A8F] mr-1">
                Destination
              </span>
              {(
                [
                  { id: "both", label: "Vercel + Render" },
                  { id: "vercel", label: "Vercel" },
                  { id: "render", label: "Render" },
                ] as const
              ).map((tab) => {
                const active = provider === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setProvider(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                      active
                        ? "border-[#7CFFB2]/40 bg-[#7CFFB2]/10 text-[#7CFFB2]"
                        : "border-white/[.08] bg-transparent text-[#8A8A8F] hover:border-white/[.2] hover:text-[#EDEDED]"
                    }`}
                  >
                    {tab.id !== "render" && <ProviderMark provider="vercel" className="w-2.5 h-2.5" />}
                    {tab.id !== "vercel" && <ProviderMark provider="render" className="w-2.5 h-2.5" />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}

              <span className="hidden sm:inline text-white/[.12] mx-1">|</span>

              <div className="inline-flex items-center rounded border border-white/[.08] bg-[#0A0A0B] p-0.5">
                {(["production", "staging"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => triggerSimulatedPush(item)}
                    className={`px-2 py-0.5 text-[11px] rounded transition-colors cursor-pointer ${
                      envKey === item
                        ? "bg-white/[.08] text-[#EDEDED]"
                        : "text-[#8A8A8F] hover:text-[#EDEDED]"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => triggerSimulatedPush(envKey)}
              disabled={isRelaying}
              className="inline-flex items-center justify-center gap-2 rounded border border-[#7CFFB2]/40 bg-[#7CFFB2]/10 px-3 py-1.5 text-[11px] text-[#7CFFB2] hover:bg-[#7CFFB2]/20 disabled:opacity-60 transition-colors cursor-pointer self-start lg:self-auto"
            >
              {isRelaying ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                  Relaying secrets...
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" aria-hidden="true" />
                  Simulate <span className="text-[#EDEDED]">cloak-env push</span>
                </>
              )}
            </button>
          </div>

          {/* 3-Column Topology Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_.9fr_1.15fr] divide-y lg:divide-y-0 lg:divide-x divide-white/[.08]">
            {/* Left: Cloak Vault Source */}
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase tracking-[.14em] text-[#8A8A8F]">
                    01 · Source Vault
                  </span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#7CFFB2]" />
                    <span className="text-sm font-medium text-[#EDEDED] capitalize">
                      {env.label}
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded border border-white/[.08] bg-white/[.02] px-2 py-0.5 text-[10px] text-[#8A8A8F]">
                  <Shield className="w-2.5 h-2.5 text-[#7CFFB2]" aria-hidden="true" />
                  {env.protectedLabel}
                </span>
              </div>

              <div className="divide-y divide-white/[.06] rounded border border-white/[.08] bg-[#0A0A0B]">
                {env.keys.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="text-[#EDEDED] truncate">{item.key}</div>
                      <div className="text-[10px] text-[#8A8A8F] mt-0.5">
                        •••••••••••• &middot; {item.version}
                      </div>
                    </div>
                    {item.badge ? (
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                          isRelaying
                            ? "border-[#7CFFB2]/50 bg-[#7CFFB2]/15 text-[#7CFFB2]"
                            : "border-white/[.08] bg-white/[.03] text-[#8A8A8F]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : (
                      <span className="text-[10px] text-[#8A8A8F]">encrypted</span>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded border border-white/[.06] bg-white/[.02] px-3 py-2 text-[11px] text-[#8A8A8F]">
                <span className="text-[#7CFFB2]">$</span> cloak-env push -e {env.label}
              </div>
            </div>

            {/* Center: Encrypted Conduit & Lease Telemetry */}
            <div className="p-5 sm:p-6 flex flex-col justify-between gap-5 bg-[#090A0B]">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[.14em] text-[#8A8A8F]">
                    02 · Sealed Relay
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-[#7CFFB2]">
                    <Zap className="w-2.5 h-2.5" aria-hidden="true" />
                    Auto-sync
                  </span>
                </div>

                {/* Animated Conduit Line */}
                <div className="relative my-5 h-7 flex items-center">
                  <div
                    className={`w-full h-px ${
                      isRelaying ? "bg-[#7CFFB2]/80" : "bg-[#7CFFB2]/30"
                    }`}
                  />
                  {!reducedMotion && (
                    <motion.span
                      aria-hidden="true"
                      className="absolute top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-[#7CFFB2] shadow-[0_0_12px_rgba(124,255,178,0.75)]"
                      animate={{ left: ["2%", "92%"], opacity: [0, 1, 1, 0] }}
                      transition={{
                        repeat: Infinity,
                        duration: isRelaying ? 0.8 : 2.5,
                        ease: "easeInOut",
                      }}
                    />
                  )}
                  <span className="relative z-10 mx-auto inline-flex items-center gap-1 rounded-full border border-[#7CFFB2]/35 bg-[#0A0A0B] px-2.5 py-0.5 text-[10px] text-[#7CFFB2]">
                    <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                    AES-256-GCM
                  </span>
                </div>
              </div>

              <ol className="space-y-2 text-[11px]">
                {RELAY_STEPS.map((step, index) => {
                  const done = !isRelaying || activeStep >= index;
                  const current = isRelaying && activeStep === index;
                  return (
                    <li
                      key={step}
                      className={`flex items-center justify-between gap-2 rounded px-2.5 py-1.5 border transition-colors ${
                        current
                          ? "border-[#7CFFB2]/40 bg-[#7CFFB2]/10 text-[#EDEDED]"
                          : done
                          ? "border-white/[.06] bg-white/[.02] text-[#EDEDED]"
                          : "border-transparent text-[#8A8A8F]/60"
                      }`}
                    >
                      <span>{step}</span>
                      <span className={done ? "text-[#7CFFB2]" : "text-[#8A8A8F]/40"}>
                        {current ? "..." : done ? <Check className="w-3 h-3" aria-hidden="true" /> : "·"}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Right: Cloud Runtime Targets */}
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-[.14em] text-[#8A8A8F]">
                  03 · Cloud Runtimes
                </span>
                <span className="text-[10px] text-[#8A8A8F] tabular-nums">
                  relay #{pushCount}
                </span>
              </div>

              <div className="space-y-3">
                {showVercel && (
                  <div className="rounded border border-white/[.1] bg-[#0A0A0B] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#EDEDED]">
                        <span className="w-6 h-6 rounded border border-white/[.12] bg-white/[.04] flex items-center justify-center text-[#EDEDED]">
                          <ProviderMark provider="vercel" className="w-3 h-3" />
                        </span>
                        <span>Vercel</span>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] ${
                          isRelaying
                            ? "border-[#7CFFB2]/40 bg-[#7CFFB2]/10 text-[#7CFFB2]"
                            : "border-[#7CFFB2]/30 bg-[#7CFFB2]/10 text-[#7CFFB2]"
                        }`}
                      >
                        {isRelaying ? "Upserting..." : `Synced · ${env.keys.length} keys`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8A8A8F]">
                      <span>{env.vercelProject}</span>
                      <div className="flex items-center gap-1">
                        {env.vercelTargets.map((target) => (
                          <span
                            key={target}
                            className="rounded border border-white/[.1] bg-white/[.03] px-1.5 py-0.5 text-[10px] text-[#EDEDED]"
                          >
                            {target}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-[10px] text-[#8A8A8F]">
                      POST /v10/projects/…/env?upsert=true &middot; encrypted
                    </div>
                  </div>
                )}

                {showRender && (
                  <div className="rounded border border-white/[.1] bg-[#0A0A0B] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#EDEDED]">
                        <span className="w-6 h-6 rounded border border-white/[.12] bg-white/[.04] flex items-center justify-center text-[#EDEDED]">
                          <ProviderMark provider="render" className="w-3 h-3" />
                        </span>
                        <span>Render</span>
                      </div>
                      <span className="rounded-full border border-[#7CFFB2]/30 bg-[#7CFFB2]/10 px-2 py-0.5 text-[10px] text-[#7CFFB2]">
                        {isRelaying ? "Updating..." : `Synced · ${env.keys.length} keys`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#8A8A8F]">
                      <span className="truncate">{env.renderService}</span>
                      <span className="rounded border border-white/[.1] bg-white/[.03] px-1.5 py-0.5 text-[10px] text-[#EDEDED] shrink-0">
                        managedKeys tracked
                      </span>
                    </div>
                    <div className="text-[10px] text-[#8A8A8F]">
                      PUT /v1/services/…/env-vars/{`{key}`} &middot; batched
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Cryptographic Guarantees Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-t border-white/[.08] bg-white/[.015] px-5 py-3.5 text-[11px] text-[#8A8A8F]">
            <span className="flex items-center gap-1.5">
              <span className="text-[#7CFFB2]">✓</span> Write-only DEK-sealed tokens
            </span>
            <span className="flex items-center gap-1.5">
              <span className="text-[#7CFFB2]">✓</span> Key material zeroed in RAM
            </span>
            <span className="flex items-center gap-1.5">
              <span className="text-[#7CFFB2]">✓</span> Safe managed-only key pruning
            </span>
            <span className="flex items-center gap-1.5">
              <span className="text-[#7CFFB2]">✓</span> HMAC-chained sync audit trail
            </span>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
