"use client";

import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";
import { SectionLabel } from "./Reveal";
import { HardDrive, Cpu, AlertTriangle, CheckCircle2, ArrowRight } from "lucide-react";

const SECRETS = [
  {
    key: "DATABASE_URL",
    preview: "postgres://user:s3cr3t@aws.neon.tech/prod",
  },
  {
    key: "STRIPE_SECRET_KEY",
    preview: "sk_live_51M09...9x8y7z",
  },
  {
    key: "JWT_SECRET",
    preview: "01f8e239b74d6c...ea10",
  },
] as const;

export function DiskMemory() {
  const ref = useRef<HTMLElement>(null);

  // 200vh section with sticky 100vh = exactly 100vh of controlled scroll runway
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end end"],
  });

  // ── Key 0: DATABASE_URL (0.10 -> 0.30) ──────────────────────────────────
  const k0DiskDim = useTransform(scrollYProgress, [0.10, 0.25], [1, 0.25]);
  const k0Strike = useTransform(scrollYProgress, [0.12, 0.28], [0, 1]);
  const k0Wiped = useTransform(scrollYProgress, [0.18, 0.28], [0, 1]);
  const k0RamScale = useTransform(scrollYProgress, [0.12, 0.28], [0, 1]);
  const k0RamOpacity = useTransform(scrollYProgress, [0.10, 0.18], [0, 1]);

  // ── Key 1: STRIPE_SECRET_KEY (0.28 -> 0.48) ─────────────────────────────
  const k1DiskDim = useTransform(scrollYProgress, [0.28, 0.43], [1, 0.25]);
  const k1Strike = useTransform(scrollYProgress, [0.30, 0.46], [0, 1]);
  const k1Wiped = useTransform(scrollYProgress, [0.36, 0.46], [0, 1]);
  const k1RamScale = useTransform(scrollYProgress, [0.30, 0.46], [0, 1]);
  const k1RamOpacity = useTransform(scrollYProgress, [0.28, 0.36], [0, 1]);

  // ── Key 2: JWT_SECRET (0.46 -> 0.66) ────────────────────────────────────
  const k2DiskDim = useTransform(scrollYProgress, [0.46, 0.61], [1, 0.25]);
  const k2Strike = useTransform(scrollYProgress, [0.48, 0.64], [0, 1]);
  const k2Wiped = useTransform(scrollYProgress, [0.54, 0.64], [0, 1]);
  const k2RamScale = useTransform(scrollYProgress, [0.48, 0.64], [0, 1]);
  const k2RamOpacity = useTransform(scrollYProgress, [0.46, 0.54], [0, 1]);

  // Grouped for iteration
  const diskDims = [k0DiskDim, k1DiskDim, k2DiskDim];
  const strikes = [k0Strike, k1Strike, k2Strike];
  const wipedOpacities = [k0Wiped, k1Wiped, k2Wiped];
  const ramScales = [k0RamScale, k1RamScale, k2RamScale];
  const ramOpacities = [k0RamOpacity, k1RamOpacity, k2RamOpacity];

  // ── Overall Resolution & Confirmation (0.62 -> 0.80) ────────────────────
  const diskExposedOpacity = useTransform(scrollYProgress, [0.60, 0.70], [1, 0]);
  const diskCleanOpacity = useTransform(scrollYProgress, [0.66, 0.78], [0, 1]);
  const diskBorder = useTransform(
    scrollYProgress,
    [0.60, 0.76],
    ["rgba(255, 255, 255, 0.12)", "rgba(124, 255, 178, 0.25)"]
  );

  const ramPendingOpacity = useTransform(scrollYProgress, [0.60, 0.70], [1, 0]);
  const ramActiveOpacity = useTransform(scrollYProgress, [0.66, 0.78], [0, 1]);
  const ramBorder = useTransform(
    scrollYProgress,
    [0.60, 0.76],
    ["rgba(255, 255, 255, 0.12)", "rgba(124, 255, 178, 0.45)"]
  );

  // Command status bar glow at completion
  const summaryOpacity = useTransform(scrollYProgress, [0.68, 0.80], [0.4, 1]);
  const summaryBorder = useTransform(
    scrollYProgress,
    [0.68, 0.80],
    ["rgba(255, 255, 255, 0.08)", "rgba(124, 255, 178, 0.3)"]
  );

  return (
    <section ref={ref} className="relative h-[200vh]">
      {/* Sticky container pinned to viewport */}
      <div className="sticky top-0 flex h-screen items-center justify-center overflow-visible pt-16 pb-8">
        <div className="mx-auto w-full max-w-[1120px] px-6">
          {/* Section Header */}
          <div className="max-w-2xl">
            <SectionLabel>Zero disk footprint</SectionLabel>
            <h2 className="section-title mt-4">
              Secret values move once. Into memory.
            </h2>
            <p className="mt-3 text-sm text-[#8A8A8F]">
              Watch secrets transfer directly from TLS into process RAM. No plaintext touches your disk.
            </p>
          </div>

          {/* Interactive Dual Cards */}
          <div className="mt-10 grid items-stretch gap-6 md:grid-cols-2 lg:gap-10">
            {/* ── LEFT: Local Filesystem / Disk ─────────────────────────── */}
            <motion.div
              style={{ borderColor: diskBorder }}
              className="flex flex-col justify-between rounded-[6px] border bg-[#0d0d0e]/90 p-5 font-mono shadow-[0_16px_40px_rgba(0,0,0,.4)] md:p-6"
            >
              <div>
                {/* Header */}
                <div className="flex items-center justify-between border-b border-white/[.08] pb-3">
                  <div className="flex items-center gap-2 text-xs text-[#8A8A8F]">
                    <HardDrive className="h-4 w-4" />
                    <span className="uppercase tracking-wider">Local Disk</span>
                  </div>
                  <div className="relative">
                    {/* Badge 1: Exposed */}
                    <motion.div
                      style={{ opacity: diskExposedOpacity }}
                      className="flex items-center gap-1.5 rounded border border-red-400/30 bg-red-400/10 px-2 py-0.5 text-[10px] text-red-300"
                    >
                      <AlertTriangle className="h-3 w-3" />
                      <span>.env plaintext exposed</span>
                    </motion.div>
                    {/* Badge 2: Clean */}
                    <motion.div
                      style={{ opacity: diskCleanOpacity }}
                      className="absolute inset-0 flex items-center gap-1.5 rounded border border-[#7CFFB2]/30 bg-[#7CFFB2]/10 px-2 py-0.5 text-[10px] text-[#7CFFB2]"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>0 files on disk</span>
                    </motion.div>
                  </div>
                </div>

                {/* Secret Rows */}
                <div className="mt-4 space-y-3">
                  {SECRETS.map((sec, i) => (
                    <motion.div
                      key={sec.key}
                      style={{ opacity: diskDims[i] }}
                      className="relative overflow-hidden rounded border border-white/[.06] bg-white/[.02] p-3 text-xs"
                    >
                      {/* Animated strike-through bar */}
                      <motion.div
                        style={{
                          scaleX: strikes[i],
                          transformOrigin: "left center",
                        }}
                        className="absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-red-400/70"
                      />

                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#EDEDED]">
                          {sec.key}
                        </span>
                        <motion.span
                          style={{ opacity: wipedOpacities[i] }}
                          className="font-mono text-[10px] text-[#8A8A8F]"
                        >
                          [wiped]
                        </motion.span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[11px] text-red-300/60">
                        {sec.preview}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* Disk Footer Notice */}
              <div className="mt-5 border-t border-white/[.06] pt-3 text-[11px] text-[#8A8A8F]">
                <span className="text-red-400/80">Traditional:</span> `.env` files sit on your SSD, readable by any compromised node_modules dependency.
              </div>
            </motion.div>

            {/* ── RIGHT: Child Process RAM ──────────────────────────────── */}
            <motion.div
              style={{ borderColor: ramBorder }}
              className="flex flex-col justify-between rounded-[6px] border bg-[#0d0d0e]/90 p-5 font-mono shadow-[0_16px_40px_rgba(0,0,0,.4)] md:p-6"
            >
              <div>
                {/* Header */}
                <div className="flex items-center justify-between border-b border-white/[.08] pb-3">
                  <div className="flex items-center gap-2 text-xs text-[#7CFFB2]">
                    <Cpu className="h-4 w-4" />
                    <span className="uppercase tracking-wider">Process RAM</span>
                  </div>
                  <div className="relative">
                    {/* Badge 1: Pending */}
                    <motion.div
                      style={{ opacity: ramPendingOpacity }}
                      className="rounded border border-white/[.12] bg-white/[.04] px-2 py-0.5 text-[10px] text-[#8A8A8F]"
                    >
                      awaiting run command...
                    </motion.div>
                    {/* Badge 2: Active */}
                    <motion.div
                      style={{ opacity: ramActiveOpacity }}
                      className="absolute inset-0 flex items-center gap-1.5 rounded border border-[#7CFFB2]/30 bg-[#7CFFB2]/10 px-2 py-0.5 text-[10px] text-[#7CFFB2]"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#7CFFB2] animate-ping" />
                      <span>3 injected · active</span>
                    </motion.div>
                  </div>
                </div>

                {/* RAM Slots */}
                <div className="mt-4 space-y-3">
                  {SECRETS.map((sec, i) => (
                    <div
                      key={sec.key}
                      className="relative h-[58px] overflow-hidden rounded border border-white/[.08] bg-black/40 p-3 text-xs"
                    >
                      {/* Animated filling bar */}
                      <motion.div
                        style={{
                          scaleX: ramScales[i],
                          opacity: ramOpacities[i],
                          transformOrigin: "left center",
                        }}
                        className="absolute inset-0 border border-[#7CFFB2]/40 bg-[#7CFFB2]/[0.12]"
                      />

                      {/* Content */}
                      <motion.div
                        style={{ opacity: ramOpacities[i] }}
                        className="relative z-10 flex h-full flex-col justify-between"
                      >
                        <div className="flex items-center justify-between font-semibold text-[#7CFFB2]">
                          <span>{sec.key}</span>
                          <span className="text-[10px] uppercase tracking-wider text-[#7CFFB2]/70">
                            RAM Slot {i + 1}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-[#EDEDED]/80">
                          injected into <span className="text-[#7CFFB2]">process.env</span> (0 disk writes)
                        </div>
                      </motion.div>
                    </div>
                  ))}
                </div>
              </div>

              {/* RAM Footer Guarantee */}
              <div className="mt-5 border-t border-white/[.06] pt-3 text-[11px] text-[#7CFFB2]/80">
                <span>Kekkai:</span> Pulled directly over TLS and injected into memory. Never written to a file.
              </div>
            </motion.div>
          </div>

          {/* Bottom Execution Callout */}
          <motion.div
            style={{
              opacity: summaryOpacity,
              borderColor: summaryBorder,
            }}
            className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[6px] border bg-white/[.02] px-5 py-3.5 font-mono text-xs"
          >
            <div className="flex items-center gap-3 text-[#EDEDED]">
              <span className="text-[#7CFFB2]">$</span>
              <span>kekkai run -- npm run dev</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#8A8A8F]">
              <ArrowRight className="h-3.5 w-3.5 text-[#7CFFB2]" />
              <span>Decrypted server-side → RAM only</span>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
