"use client";

import { motion, useScroll, useTransform, useSpring, MotionValue } from "framer-motion";
import { useRef, useEffect, useState, useMemo } from "react";
import {
  HardDrive,
  Cpu,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Terminal as TerminalIcon,
  Zap,
  Lock,
  Radio,
  FileCode,
  Shield,
  Activity,
  Layers,
} from "lucide-react";

interface SecretItem {
  key: string;
  maskedDisk: string;
  slotAddress: string;
  slotId: string;
  type: string;
}

const SECRETS: SecretItem[] = [
  {
    key: "DATABASE_URL",
    maskedDisk: "postgres://<user>:<password>@<host>/<database>",
    slotAddress: "0x7FFF0018",
    slotId: "SLOT 01",
    type: "CONN_URI",
  },
  {
    key: "STRIPE_SECRET_KEY",
    maskedDisk: "sk_live_51M••••••••••••••••9x8y7z",
    slotAddress: "0x7FFF0040",
    slotId: "SLOT 02",
    type: "API_TOKEN",
  },
  {
    key: "JWT_SECRET",
    maskedDisk: "e3b0c44298fc1c149afbf4c8996fb92427ae",
    slotAddress: "0x7FFF0068",
    slotId: "SLOT 03",
    type: "SIGNING_KEY",
  },
];

export function DiskMemory() {
  const containerRef = useRef<HTMLElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      setReducedMotion(mq.matches);
      const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, []);

  // 240vh total scroll runway for smooth, high-precision cinematic narrative
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  // Inertial spring for buttery fluid response on all trackpads and scroll wheels
  const progress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    restDelta: 0.001,
  });

  // ── Key 0: DATABASE_URL (0.08 -> 0.28) ────────────────────────────────────
  const k0DiskDim = useTransform(progress, [0.08, 0.22], [1, 0.18]);
  const k0Strike = useTransform(progress, [0.10, 0.24], [0, 1]);
  const k0Wiped = useTransform(progress, [0.16, 0.26], [0, 1]);
  const k0Packet = useTransform(progress, [0.08, 0.24], [0, 1]);
  const k0PacketLeft = useTransform(k0Packet, [0, 1], ["0%", "100%"]);
  const k0PacketOpacity = useTransform(k0Packet, [0, 0.08, 0.92, 1], [0, 1, 1, 0]);
  const k0PacketScale = useTransform(k0Packet, [0, 0.5, 1], [0.8, 1.25, 0.8]);
  const k0RamScale = useTransform(progress, [0.14, 0.28], [0, 1]);
  const k0RamOpacity = useTransform(progress, [0.12, 0.24], [0.12, 1]);
  const k0RamActive = useTransform(progress, [0.22, 0.28], [0, 1]);

  // ── Key 1: STRIPE_SECRET_KEY (0.26 -> 0.46) ───────────────────────────────
  const k1DiskDim = useTransform(progress, [0.26, 0.40], [1, 0.18]);
  const k1Strike = useTransform(progress, [0.28, 0.42], [0, 1]);
  const k1Wiped = useTransform(progress, [0.34, 0.44], [0, 1]);
  const k1Packet = useTransform(progress, [0.26, 0.42], [0, 1]);
  const k1PacketLeft = useTransform(k1Packet, [0, 1], ["0%", "100%"]);
  const k1PacketOpacity = useTransform(k1Packet, [0, 0.08, 0.92, 1], [0, 1, 1, 0]);
  const k1PacketScale = useTransform(k1Packet, [0, 0.5, 1], [0.8, 1.25, 0.8]);
  const k1RamScale = useTransform(progress, [0.32, 0.46], [0, 1]);
  const k1RamOpacity = useTransform(progress, [0.30, 0.42], [0.12, 1]);
  const k1RamActive = useTransform(progress, [0.40, 0.46], [0, 1]);

  // ── Key 2: JWT_SECRET (0.44 -> 0.64) ──────────────────────────────────────
  const k2DiskDim = useTransform(progress, [0.44, 0.58], [1, 0.18]);
  const k2Strike = useTransform(progress, [0.46, 0.60], [0, 1]);
  const k2Wiped = useTransform(progress, [0.52, 0.62], [0, 1]);
  const k2Packet = useTransform(progress, [0.44, 0.60], [0, 1]);
  const k2PacketLeft = useTransform(k2Packet, [0, 1], ["0%", "100%"]);
  const k2PacketOpacity = useTransform(k2Packet, [0, 0.08, 0.92, 1], [0, 1, 1, 0]);
  const k2PacketScale = useTransform(k2Packet, [0, 0.5, 1], [0.8, 1.25, 0.8]);
  const k2RamScale = useTransform(progress, [0.50, 0.64], [0, 1]);
  const k2RamOpacity = useTransform(progress, [0.48, 0.60], [0.12, 1]);
  const k2RamActive = useTransform(progress, [0.58, 0.64], [0, 1]);

  const diskDims = useMemo(() => [k0DiskDim, k1DiskDim, k2DiskDim], [k0DiskDim, k1DiskDim, k2DiskDim]);
  const strikes = useMemo(() => [k0Strike, k1Strike, k2Strike], [k0Strike, k1Strike, k2Strike]);
  const wipedOpacities = useMemo(() => [k0Wiped, k1Wiped, k2Wiped], [k0Wiped, k1Wiped, k2Wiped]);
  const packetLefts = useMemo(() => [k0PacketLeft, k1PacketLeft, k2PacketLeft], [k0PacketLeft, k1PacketLeft, k2PacketLeft]);
  const packetOpacities = useMemo(() => [k0PacketOpacity, k1PacketOpacity, k2PacketOpacity], [k0PacketOpacity, k1PacketOpacity, k2PacketOpacity]);
  const packetScales = useMemo(() => [k0PacketScale, k1PacketScale, k2PacketScale], [k0PacketScale, k1PacketScale, k2PacketScale]);
  const ramScales = useMemo(() => [k0RamScale, k1RamScale, k2RamScale], [k0RamScale, k1RamScale, k2RamScale]);
  const ramOpacities = useMemo(() => [k0RamOpacity, k1RamOpacity, k2RamOpacity], [k0RamOpacity, k1RamOpacity, k2RamOpacity]);
  const ramActives = useMemo(() => [k0RamActive, k1RamActive, k2RamActive], [k0RamActive, k1RamActive, k2RamActive]);

  // ── Global System Resolution & Verification (0.60 -> 0.82) ─────────────────
  const diskExposedOpacity = useTransform(progress, [0.56, 0.68], [1, 0]);
  const diskCleanOpacity = useTransform(progress, [0.62, 0.76], [0, 1]);
  const diskBorderColor = useTransform(
    progress,
    [0.58, 0.78],
    ["rgba(248, 113, 113, 0.18)", "rgba(124, 255, 178, 0.32)"]
  );
  const diskHeaderBg = useTransform(
    progress,
    [0.58, 0.78],
    ["rgba(239, 68, 68, 0.08)", "rgba(124, 255, 178, 0.08)"]
  );

  const ramPendingOpacity = useTransform(progress, [0.56, 0.68], [1, 0]);
  const ramActiveOpacity = useTransform(progress, [0.62, 0.76], [0, 1]);
  const ramBorderColor = useTransform(
    progress,
    [0.58, 0.78],
    ["rgba(255, 255, 255, 0.08)", "rgba(124, 255, 178, 0.65)"]
  );
  const ramGlowShadow = useTransform(
    progress,
    [0.58, 0.80],
    ["0 24px 60px rgba(0,0,0,0.6)", "0 24px 70px rgba(124, 255, 178, 0.15)"]
  );

  // Central TLS Gateway Node Glow & Activity
  const gatewayPulseScale = useTransform(progress, [0.08, 0.60, 0.78], [1, 1.04, 1]);
  const gatewayBorder = useTransform(
    progress,
    [0.08, 0.40, 0.78],
    ["rgba(255, 255, 255, 0.1)", "rgba(34, 211, 238, 0.6)", "rgba(124, 255, 178, 0.5)"]
  );
  const gatewayGlow = useTransform(
    progress,
    [0.08, 0.40, 0.78],
    [
      "0 0 0px rgba(34, 211, 238, 0)",
      "0 0 32px rgba(34, 211, 238, 0.38)",
      "0 0 24px rgba(124, 255, 178, 0.3)",
    ]
  );

  // Bottom Execution Pod
  const cmdOpacity = useTransform(progress, [0.68, 0.84], [0.35, 1]);
  const cmdBorder = useTransform(
    progress,
    [0.68, 0.84],
    ["rgba(255, 255, 255, 0.08)", "rgba(124, 255, 178, 0.42)"]
  );
  const cmdGlow = useTransform(
    progress,
    [0.68, 0.84],
    ["0 0 0px transparent", "0 10px 40px rgba(124, 255, 178, 0.12)"]
  );

  return (
    <section
      ref={containerRef}
      className="relative h-[240vh] bg-[#07090B] text-[#EDEDED] selection:bg-[#7CFFB2] selection:text-[#07090B]"
    >
      {/* ── Background Cybernetic Architecture ────────────────────────────── */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Precision isometric technical micro-grid */}
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage: `
              linear-gradient(to right, rgba(255,255,255,0.15) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(255,255,255,0.15) 1px, transparent 1px)
            `,
            backgroundSize: "36px 36px",
          }}
        />

        {/* Fine radar dot overlay */}
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: "radial-gradient(rgba(255, 255, 255, 0.5) 1px, transparent 1px)",
            backgroundSize: "18px 18px",
          }}
        />

        {/* Ambient Top Emerald/Cyan Zenith Nebula */}
        <div className="absolute -top-36 left-1/2 -translate-x-1/2 w-[840px] h-[480px] bg-gradient-to-b from-[#7CFFB2]/14 via-[#22D3EE]/10 to-transparent blur-[140px]" />

        {/* Threat-zone subtle crimson wash behind local disk */}
        <div className="absolute top-1/2 left-[12%] -translate-y-1/2 w-[460px] h-[420px] bg-red-600/[0.04] blur-[150px]" />

        {/* Safe-zone emerald wash behind process RAM */}
        <div className="absolute top-1/2 right-[12%] -translate-y-1/2 w-[520px] h-[440px] bg-[#7CFFB2]/[0.08] blur-[150px]" />

        {/* Ambient horizontal circuit light line */}
        <div className="absolute top-1/3 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/[0.04] to-transparent" />
        <div className="absolute top-2/3 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#7CFFB2]/[0.04] to-transparent" />
      </div>

      {/* ── Sticky Viewport Window ────────────────────────────────────────── */}
      <div className="sticky top-0 flex min-h-screen flex-col justify-center overflow-visible py-8 md:py-12">
        <div className="relative mx-auto w-full max-w-[1260px] px-4 sm:px-6 lg:px-8">

          {/* ── Section Header ────────────────────────────────────────────── */}
          <div className="text-center max-w-3xl mx-auto">
            <p className="mb-4 font-mono text-[11px] uppercase tracking-[.18em] text-[#7CFFB2]">
              Zero disk footprint
            </p>

            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-medium tracking-[-0.04em] text-[#EDEDED] leading-[1.08]">
              Secrets in. Disk untouched.
            </h2>

            <p className="mt-4 text-sm md:text-base text-[#8A8A8F] max-w-2xl mx-auto leading-relaxed">
              Cloak fetches encrypted values over TLS and injects them directly into your running process.
              Plaintext never needs to land in a local .env file.
            </p>
          </div>

          {/* ── Visualization Canvas: Disk vs Central Gateway vs RAM ──────── */}
          <div className="mt-8 lg:mt-10 grid grid-cols-1 lg:grid-cols-[1fr_200px_1fr] items-center gap-6 lg:gap-4">

            {/* ════ LEFT: LOCAL DISK (PERSISTENT STORAGE) ═══════════════════ */}
            <motion.div
              style={{
                borderColor: diskBorderColor,
              }}
              className="relative flex flex-col justify-between rounded-xl border bg-[#090C0F]/95 backdrop-blur-xl p-5 md:p-6 font-mono shadow-[0_24px_60px_rgba(0,0,0,0.65)] transition-colors overflow-hidden group"
            >
              {/* Corner tech accent bracket */}
              <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-red-500/40 pointer-events-none" />
              <div className="absolute top-0 right-0 w-2 h-2 border-t border-r border-red-500/40 pointer-events-none" />

              {/* Technical sector watermark */}
              <div className="absolute top-2 right-3 opacity-25 pointer-events-none text-[9px] text-[#8A8A8F] flex items-center gap-1">
                <span className="w-1 h-1 rounded-full bg-red-400" />
                <span>FS://BLOCK-SECTOR-0</span>
              </div>

              <div>
                {/* Panel Header */}
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                  <div className="flex items-center gap-3">
                    <motion.div
                      style={{ backgroundColor: diskHeaderBg }}
                      className="w-9 h-9 rounded-lg border border-red-500/25 flex items-center justify-center text-red-400 transition-colors"
                    >
                      <HardDrive className="h-4.5 w-4.5" />
                    </motion.div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#EDEDED]">
                          Local Disk
                        </span>
                        <span className="text-[10px] text-red-400/95 bg-red-500/10 px-2 py-0.5 rounded border border-red-500/25 font-bold">
                          .env.local
                        </span>
                      </div>
                      <span className="text-[10px] text-[#8A8A8F]">
                        Persistent non-volatile SSD storage
                      </span>
                    </div>
                  </div>

                  {/* Dual Status Pill */}
                  <div className="relative">
                    {/* State 1: Exposed Warning */}
                    <motion.div
                      style={{ opacity: reducedMotion ? 0 : diskExposedOpacity }}
                      className="flex items-center gap-1.5 rounded-full border border-red-500/35 bg-red-500/10 px-3 py-1 text-[10px] text-red-300 font-bold"
                    >
                      <AlertTriangle className="h-3 w-3 text-red-400 shrink-0" />
                      <span className="whitespace-nowrap">PLAINTEXT AT REST</span>
                    </motion.div>

                    {/* State 2: Clean Zero Footprint */}
                    <motion.div
                      style={{ opacity: reducedMotion ? 1 : diskCleanOpacity }}
                      className="absolute inset-0 flex items-center gap-1.5 rounded-full border border-[#7CFFB2]/40 bg-[#7CFFB2]/15 px-3 py-1 text-[10px] text-[#7CFFB2] font-bold shadow-[0_0_15px_rgba(124,255,178,0.2)]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#7CFFB2] shrink-0" />
                      <span className="whitespace-nowrap">0 B ON DISK · SAFE</span>
                    </motion.div>
                  </div>
                </div>

                {/* Secret Key Rows */}
                <div className="mt-5 space-y-3">
                  {SECRETS.map((sec, i) => (
                    <motion.div
                      key={sec.key}
                      style={{ opacity: reducedMotion ? 0.25 : diskDims[i] }}
                      className="relative overflow-hidden rounded-lg border border-white/[0.07] bg-black/40 p-3 text-xs transition-colors"
                    >
                      {/* Laser red strike-through line */}
                      <motion.div
                        style={{
                          scaleX: reducedMotion ? 1 : strikes[i],
                          transformOrigin: "left center",
                        }}
                        className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-gradient-to-r from-red-500 via-red-400 to-red-300 shadow-[0_0_12px_rgba(239,68,68,0.9)] z-20 pointer-events-none"
                      />

                      <div className="flex items-center justify-between z-10 relative">
                        <div className="flex items-center gap-2">
                          <FileCode className="w-3.5 h-3.5 text-red-400/80" />
                          <span className="font-semibold text-[#EDEDED]">{sec.key}</span>
                        </div>
                        <motion.span
                          style={{ opacity: reducedMotion ? 1 : wipedOpacities[i] }}
                          className="font-mono text-[9px] uppercase tracking-wider text-red-400 font-bold bg-red-500/15 border border-red-500/30 px-2 py-0.5 rounded shadow-[0_0_10px_rgba(239,68,68,0.2)]"
                        >
                          [WIPED FROM SSD]
                        </motion.span>
                      </div>

                      <div className="mt-1.5 truncate font-mono text-[11px] text-red-300/65 z-10 relative pl-5">
                        {sec.maskedDisk}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* Disk Footer Notice */}
              <div className="mt-5 border-t border-white/[0.07] pt-3.5 flex items-center justify-between text-[11px] text-[#8A8A8F]">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                  <span>SSD Exposure:</span>
                </div>
                <div className="font-mono flex items-center gap-2">
                  <span className="text-red-300/80 line-through">248 B</span>
                  <ArrowRight className="w-3 h-3 text-[#7CFFB2]" />
                  <span className="text-[#7CFFB2] font-bold">0 B (CLEAN)</span>
                </div>
              </div>
            </motion.div>

            {/* ════ CENTER: ENCRYPTED TLS 1.3 IN-FLIGHT PIPELINE ═══════════ */}
            <div className="relative flex flex-col items-center justify-center py-2 lg:py-0">
              {/* Desktop Horizontal Conduit */}
              <div className="hidden lg:flex flex-col items-center justify-center w-full relative">
                {/* Background Transit Track Bus Line */}
                <div className="w-full h-px bg-gradient-to-r from-red-500/40 via-cyan-400/60 to-[#7CFFB2]/60 relative">
                  {/* Subtle pulsing line glow */}
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-cyan-400/40 to-transparent blur-[1px]" />
                </div>

                {/* Flying In-Flight Encrypted TLS Packets */}
                {SECRETS.map((sec, i) => (
                  <motion.div
                    key={`packet-${sec.key}`}
                    style={{
                      left: packetLefts[i],
                      opacity: packetOpacities[i],
                      scale: packetScales[i],
                    }}
                    className="absolute -top-2.5 w-5 h-5 rounded-full bg-cyan-400 shadow-[0_0_18px_#22D3EE] flex items-center justify-center pointer-events-none z-30"
                  >
                    <span className="w-2 h-2 rounded-full bg-white shadow-[0_0_6px_#fff]" />
                  </motion.div>
                ))}

                {/* Central Cryptographic Enclave Gateway Node */}
                <motion.div
                  style={{
                    borderColor: gatewayBorder,
                    boxShadow: gatewayGlow,
                    scale: gatewayPulseScale,
                  }}
                  className="my-3 flex flex-col items-center justify-center p-3 rounded-lg border bg-[#0A0D10] z-20 w-40 text-center shadow-[0_16px_36px_rgba(0,0,0,0.7)]"
                >
                  <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#EDEDED] uppercase tracking-wider">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#7CFFB2]" />
                    <span>TLS 1.3 TUNNEL</span>
                  </div>
                  <div className="font-mono text-[9px] text-[#8A8A8F] tracking-tight mt-1">
                    AES-256-GCM
                  </div>
                </motion.div>

                {/* Bottom Directional Flow Vector */}
                <div className="w-full flex items-center justify-center text-[10px] font-mono text-[#8A8A8F] mt-1 gap-1.5">
                  <span className="tracking-widest">TLS</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#7CFFB2]" />
                  <span className="text-[#7CFFB2] font-bold tracking-widest">RAM ONLY</span>
                </div>
              </div>

              {/* Mobile Vertical Bridge */}
              <div className="flex lg:hidden items-center justify-center gap-3 w-full py-2 font-mono text-[11px] text-[#8A8A8F]">
                <div className="h-6 w-px bg-white/[.12]" />
                <span className="text-[#7CFFB2] font-mono text-[10px] tracking-wider uppercase">
                  TLS 1.3 in-flight injection
                </span>
                <div className="h-6 w-px bg-white/[.12]" />
              </div>
            </div>

            {/* ════ RIGHT: PROCESS MEMORY (VOLATILE RAM) ════════════════════ */}
            <motion.div
              style={{
                borderColor: ramBorderColor,
                boxShadow: ramGlowShadow,
              }}
              className="relative flex flex-col justify-between rounded-xl border bg-[#06120D]/95 backdrop-blur-xl p-5 md:p-6 font-mono shadow-[0_24px_60px_rgba(0,0,0,0.65)] transition-colors overflow-hidden group"
            >
              {/* Corner tech accent bracket */}
              <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-[#7CFFB2]/50 pointer-events-none" />
              <div className="absolute top-0 right-0 w-2 h-2 border-t border-r border-[#7CFFB2]/50 pointer-events-none" />

              {/* Technical RAM watermark */}
              <div className="absolute top-2 right-3 opacity-30 pointer-events-none text-[9px] text-[#7CFFB2] flex items-center gap-1 font-bold">
                <span className="w-1 h-1 rounded-full bg-[#7CFFB2] animate-ping" />
                <span>RAM://VIRT-MEM-PAGE</span>
              </div>

              <div>
                {/* Panel Header */}
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#7CFFB2]/15 border border-[#7CFFB2]/35 flex items-center justify-center text-[#7CFFB2] shadow-[0_0_15px_rgba(124,255,178,0.2)]">
                      <Cpu className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#7CFFB2]">
                          Process Memory
                        </span>
                        <span className="text-[10px] text-[#7CFFB2] bg-[#7CFFB2]/15 px-2 py-0.5 rounded border border-[#7CFFB2]/30 font-bold">
                          process.env
                        </span>
                      </div>
                      <span className="text-[10px] text-[#8A8A8F]">
                        PID: 4821 (Isolated Virtual Address Space)
                      </span>
                    </div>
                  </div>

                  {/* Dual Status Pill */}
                  <div className="relative">
                    {/* State 1: Awaiting */}
                    <motion.div
                      style={{ opacity: reducedMotion ? 0 : ramPendingOpacity }}
                      className="flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[10px] text-[#8A8A8F]"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white/40" />
                      <span className="whitespace-nowrap">AWAITING INJECTION</span>
                    </motion.div>

                    {/* State 2: Active Injection */}
                    <motion.div
                      style={{ opacity: reducedMotion ? 1 : ramActiveOpacity }}
                      className="absolute inset-0 flex items-center gap-1.5 rounded-full border border-[#7CFFB2]/40 bg-[#7CFFB2]/20 px-3 py-1 text-[10px] text-[#7CFFB2] font-bold shadow-[0_0_20px_rgba(124,255,178,0.3)]"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#7CFFB2] animate-ping" />
                      <span className="whitespace-nowrap font-bold">3 INJECTED · RUNNING</span>
                    </motion.div>
                  </div>
                </div>

                {/* Memory Slots */}
                <div className="mt-5 space-y-3">
                  {SECRETS.map((sec, i) => (
                    <div
                      key={sec.key}
                      className="relative h-[64px] overflow-hidden rounded-lg border border-white/[0.09] bg-black/60 p-3 text-xs"
                    >
                      {/* Active emerald filling wave */}
                      <motion.div
                        style={{
                          scaleX: reducedMotion ? 1 : ramScales[i],
                          opacity: reducedMotion ? 1 : ramOpacities[i],
                          transformOrigin: "left center",
                        }}
                        className="absolute inset-0 border border-[#7CFFB2]/60 bg-gradient-to-r from-[#7CFFB2]/25 via-[#22D3EE]/20 to-[#7CFFB2]/30 shadow-[inset_0_0_20px_rgba(124,255,178,0.25)]"
                      />

                      {/* Memory Slot Content */}
                      <motion.div
                        style={{ opacity: reducedMotion ? 1 : ramOpacities[i] }}
                        className="relative z-10 flex h-full flex-col justify-between"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#7CFFB2] flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#7CFFB2] shadow-[0_0_8px_#7CFFB2]" />
                            {sec.key}
                          </span>
                          <div className="flex items-center gap-1.5 font-mono">
                            <span className="text-[9px] uppercase tracking-wider text-[#8A8A8F]">
                              {sec.slotId}
                            </span>
                            <span className="text-[9px] uppercase tracking-wider font-mono text-[#7CFFB2] font-bold bg-[#7CFFB2]/15 border border-[#7CFFB2]/35 px-1.5 py-0.5 rounded">
                              {sec.slotAddress}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between font-mono text-[10px] text-[#EDEDED]/90">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#8A8A8F]">allocated to</span>
                            <span className="text-[#7CFFB2] font-bold">process.env</span>
                          </div>
                          <div className="flex items-center gap-1 text-[9px] text-[#7CFFB2] font-bold">
                            <CheckCircle2 className="w-3 h-3 text-[#7CFFB2]" />
                            <span>0 DISK WRITES</span>
                          </div>
                        </div>
                      </motion.div>
                    </div>
                  ))}
                </div>
              </div>

              {/* RAM Footer Notice */}
              <div className="mt-5 border-t border-white/[0.07] pt-3.5 flex items-center justify-between text-[11px] text-[#7CFFB2]/95">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#7CFFB2]" />
                  <span>Runtime Memory:</span>
                </div>
                <div className="font-mono font-bold text-[#EDEDED] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#7CFFB2]" />
                  <span>Volatile Heap (Unwritten to Disk)</span>
                </div>
              </div>
            </motion.div>
          </div>

          {/* ── Bottom Execution Terminal Callout ─────────────────────────── */}
          <motion.div
            style={{
              opacity: reducedMotion ? 1 : cmdOpacity,
              borderColor: cmdBorder,
              boxShadow: cmdGlow,
            }}
            className="mt-7 md:mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-[#090C0F]/95 backdrop-blur-xl px-5 py-3.5 font-mono text-xs shadow-[0_16px_40px_rgba(0,0,0,0.65)]"
          >
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-[#7CFFB2]/15 border border-[#7CFFB2]/35 text-[#7CFFB2] shadow-[0_0_12px_rgba(124,255,178,0.2)]">
                <TerminalIcon className="w-4 h-4" />
              </div>
              <div className="flex items-center gap-2 text-[#EDEDED]">
                <span className="text-[#7CFFB2] font-bold">$</span>
                <span className="font-bold tracking-tight">cloak-env run -- npm run dev</span>
              </div>
            </div>

            <div className="flex items-center gap-4 text-[11px] flex-wrap">
              <div className="flex items-center gap-1.5 text-cyan-300 font-medium">
                <Zap className="h-3.5 w-3.5 text-cyan-400" />
                <span>Decrypted server-side → RAM only</span>
              </div>
              <span className="text-white/20 hidden sm:inline">|</span>
              <div className="flex items-center gap-1.5 text-[#7CFFB2] font-bold">
                <span className="h-2 w-2 rounded-full bg-[#7CFFB2] animate-pulse shadow-[0_0_8px_#7CFFB2]" />
                <span>Zero Plaintext Touched Disk</span>
              </div>
            </div>
          </motion.div>

        </div>
      </div>
    </section>
  );
}
