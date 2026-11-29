import Link from "next/link";
import { DiskMemory } from "@/components/marketing/DiskMemory";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import {
  ShieldCheck,
  Lock,
  Cpu,
  Database,
  FileCode,
  CheckCircle2,
  Terminal,
  ArrowRight,
  HardDrive,
  AlertTriangle,
  Layers,
  Zap,
  Key,
  ChevronRight,
  ShieldAlert,
  Server,
  Network,
} from "lucide-react";

export const metadata = {
  title: "Under the Hood: Architecture & Working Mechanism — Cloak",
  description:
    "Comprehensive technical documentation and interactive simulation of Cloak's zero-disk secret injection, two-tier envelope encryption, and tamper-evident audit ledger.",
};

export default function WorkingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#0A0A0B] text-[#EDEDED]">
      <MarketingNav />

      <main className="relative">
        {/* ── Page Header / Breadcrumbs ────────────────────────────────────── */}
        <section className="mx-auto max-w-[1120px] px-6 pt-36 pb-12 md:pt-44 md:pb-16">
          <div className="flex items-center gap-2 font-mono text-xs text-[#8A8A8F]">
            <Link href="/" className="hover:text-[#EDEDED] transition-colors">
              Home
            </Link>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-[#7CFFB2]">Architecture & Working</span>
          </div>

          <div className="mt-8 max-w-4xl">
            <p className="font-mono text-[11px] uppercase tracking-[.18em] text-[#7CFFB2]">
              Technical Specification & Internals
            </p>
            <h1 className="mt-4 text-4xl sm:text-6xl font-medium tracking-[-0.05em] text-[#EDEDED] leading-[1.05]">
              How Cloak works under the hood.
            </h1>
            <p className="mt-6 text-base sm:text-lg leading-relaxed text-[#8A8A8F] max-w-3xl">
              An exhaustive architectural walkthrough of Cloak’s zero-disk process memory injection,
              two-tier envelope encryption hierarchy, Additional Authenticated Data (AAD) bindings,
              and fail-closed cryptographic audit ledger.
            </p>

            {/* Invariant badging */}
            <div className="mt-8 flex flex-wrap gap-2.5 font-mono text-[11px]">
              <span className="rounded border border-white/[.12] bg-white/[.03] px-3 py-1 text-[#EDEDED]">
                Next.js 16 + Express API
              </span>
              <span className="rounded border border-[#7CFFB2]/30 bg-[#7CFFB2]/10 px-3 py-1 text-[#7CFFB2]">
                AES-256-GCM + Per-Project DEK
              </span>
              <span className="rounded border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-cyan-300">
                0 Bytes Written to SSD
              </span>
              <span className="rounded border border-white/[.12] bg-white/[.03] px-3 py-1 text-[#EDEDED]">
                HMAC-SHA256 Chained Ledger
              </span>
            </div>
          </div>
        </section>

        {/* ── Interactive Architecture Simulation (Secrets in. Disk untouched.) ── */}
        <section className="section-border relative">
          <div className="mx-auto max-w-[1120px] px-6 pt-12 pb-4">
            <div className="flex items-center justify-between border-b border-white/[.08] pb-4">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[.18em] text-[#7CFFB2]">
                  Live Mechanism Simulation
                </span>
                <h2 className="text-xl font-medium tracking-tight text-[#EDEDED] mt-1">
                  Zero-Disk Injection Pipeline
                </h2>
              </div>
              <span className="hidden sm:inline font-mono text-xs text-[#8A8A8F]">
                Scroll down to observe memory lifecycle ↓
              </span>
            </div>
          </div>

          {/* Embedded Interactive Simulation */}
          <div className="relative">
            <DiskMemory />
          </div>
        </section>

        {/* ── Deep Technical Documentation ─────────────────────────────────── */}
        <section className="section-border">
          <div className="mx-auto max-w-[1120px] px-6 py-20 md:py-32 space-y-24">

            {/* Document Overview Callout */}
            <div className="rounded-xl border border-white/[.08] bg-white/[.02] p-8 md:p-10">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-[#7CFFB2]/10 border border-[#7CFFB2]/20 text-[#7CFFB2]">
                  <Server className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-medium tracking-tight text-[#EDEDED]">
                    High-Assurance Security Architecture
                  </h3>
                  <p className="text-xs font-mono text-[#8A8A8F] mt-0.5">
                    Verified against the production Cloak codebase
                  </p>
                </div>
              </div>
              <p className="mt-5 text-sm leading-7 text-[#8A8A8F]">
                Cloak operates on a fundamental security principle: <span className="text-[#EDEDED] font-semibold">secrets belong only in volatile process memory</span>.
                Conventional workflows write plaintext `.env` files to SSD storage, exposing them to disk block residue, git commits, unencrypted cloud backups, malware scanners, and multi-user machine access. Cloak eliminates local disk persistence entirely while introducing cryptographic tamper resistance at every tier.
              </p>
            </div>

            {/* ── SECTION 1: Zero-Disk Footprint & Runtime Process Injection ──── */}
            <div id="runtime-injection" className="scroll-mt-24">
              <div className="flex items-center gap-3 font-mono text-xs text-[#7CFFB2] uppercase tracking-[.18em]">
                <Cpu className="w-4 h-4" />
                <span>Section 01</span>
              </div>
              <h2 className="mt-3 text-2xl sm:text-3xl font-medium tracking-tight text-[#EDEDED]">
                Zero-Disk Footprint & Runtime Process Injection
              </h2>
              <p className="mt-4 text-sm leading-7 text-[#8A8A8F]">
                When an engineer or automated CI job runs <code className="text-[#7CFFB2] font-mono">$ cloak-env run -- npm run dev</code>,
                the CLI communicates directly with the vault over TLS 1.3 to pull the encrypted environment payloads.
              </p>

              <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="rounded-lg border border-white/[.08] bg-black/40 p-6 space-y-3 font-mono text-xs">
                  <div className="flex items-center justify-between text-red-400 font-bold border-b border-white/[.08] pb-3">
                    <span className="flex items-center gap-2">
                      <HardDrive className="w-4 h-4" />
                      Legacy .env File Workflow
                    </span>
                    <span className="text-[10px] bg-red-500/10 border border-red-500/30 px-2 py-0.5 rounded">VULNERABLE</span>
                  </div>
                  <ul className="space-y-2 text-[#8A8A8F] pt-2">
                    <li className="flex items-start gap-2">
                      <span className="text-red-400">✕</span> Plaintext saved to persistent SSD flash blocks
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-red-400">✕</span> Leaves un-sanitized fragments in filesystem journal
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-red-400">✕</span> Accidental <code className="text-red-300">git add .</code> commits credentials to repo history
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-red-400">✕</span> Stale credentials persist after developer leaves
                    </li>
                  </ul>
                </div>

                <div className="rounded-lg border border-[#7CFFB2]/30 bg-[#06120D]/60 p-6 space-y-3 font-mono text-xs">
                  <div className="flex items-center justify-between text-[#7CFFB2] font-bold border-b border-white/[.08] pb-3">
                    <span className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" />
                      Cloak In-Memory Injection
                    </span>
                    <span className="text-[10px] bg-[#7CFFB2]/15 border border-[#7CFFB2]/35 px-2 py-0.5 rounded">ZERO DISK</span>
                  </div>
                  <ul className="space-y-2 text-[#8A8A8F] pt-2">
                    <li className="flex items-start gap-2">
                      <span className="text-[#7CFFB2]">✓</span> Decrypted directly inside CLI process memory over TLS
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-[#7CFFB2]">✓</span> Passed via <code className="text-[#7CFFB2]">child_process.spawn(cmd, &#123; env &#125;)</code>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-[#7CFFB2]">✓</span> 0 bytes written to file table, inode, or swap disk
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-[#7CFFB2]">✓</span> Memory deallocated immediately on process exit
                    </li>
                  </ul>
                </div>
              </div>

              {/* Technical Code Representation */}
              <div className="mt-8 rounded-lg border border-white/[.08] bg-[#07090B] p-5 font-mono text-xs">
                <div className="flex items-center justify-between text-[11px] text-[#8A8A8F] border-b border-white/[.08] pb-3 mb-4">
                  <span>RUNTIME INJECTION MECHANISM</span>
                  <span className="text-[#7CFFB2]">packages/cli/src/commands/run.ts</span>
                </div>
                <pre className="text-xs leading-6 overflow-x-auto text-[#8A8A8F]">
                  <span className="text-[#8A8A8F]">// 1. Retrieve & decrypt vault secrets into memory over TLS</span>{"\n"}
                  <span className="text-[#EDEDED]">const</span> secrets = <span className="text-[#7CFFB2]">await</span> api.pullEnvironmentSecrets(envId);{"\n"}
                  {"\n"}
                  <span className="text-[#8A8A8F]">// 2. Merge decrypted key-values into virtual child process environment</span>{"\n"}
                  <span className="text-[#EDEDED]">const</span> childEnv = &#123; ...process.env, ...secrets &#125;;{"\n"}
                  {"\n"}
                  <span className="text-[#8A8A8F]">// 3. Spawn child process without touching disk storage</span>{"\n"}
                  <span className="text-[#EDEDED]">const</span> child = spawn(command, args, &#123;{"\n"}
                  {"  "}env: childEnv,{"\n"}
                  {"  "}stdio: &quot;inherit&quot;,{"\n"}
                  &#125;);{"\n"}
                  {"\n"}
                  <span className="text-[#8A8A8F]">// 4. Automatic memory cleanup on process termination</span>{"\n"}
                  child.on(&quot;exit&quot;, (code) =&gt; process.exit(code ?? 0));
                </pre>
              </div>
            </div>

            {/* ── SECTION 2: Two-Tier Envelope Encryption & AAD Binding ──────── */}
            <div id="envelope-encryption" className="scroll-mt-24 border-t border-white/[.08] pt-20">
              <div className="flex items-center gap-3 font-mono text-xs text-[#7CFFB2] uppercase tracking-[.18em]">
                <Lock className="w-4 h-4" />
                <span>Section 02</span>
              </div>
              <h2 className="mt-3 text-2xl sm:text-3xl font-medium tracking-tight text-[#EDEDED]">
                Two-Tier Envelope Encryption & Additional Authenticated Data (AAD)
              </h2>
              <p className="mt-4 text-sm leading-7 text-[#8A8A8F]">
                Cloak uses a cryptographic two-tier key hierarchy modeled after enterprise cloud KMS architectures.
                A single compromise of a database row cannot decrypt other secrets, nor can ciphertexts be transplanted across environments.
              </p>

              <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6 font-mono text-xs">
                <div className="rounded-lg border border-white/[.08] bg-white/[.02] p-5">
                  <div className="text-[#7CFFB2] font-bold text-sm">Master KEK</div>
                  <div className="text-[10px] text-[#8A8A8F] mt-1">Key Encryption Key</div>
                  <p className="mt-4 text-xs font-sans text-[#8A8A8F] leading-6">
                    A 256-bit AES master key stored exclusively in the host environment configuration, outside PostgreSQL.
                    Used solely to wrap and unwrap per-project Data Encryption Keys.
                  </p>
                </div>

                <div className="rounded-lg border border-white/[.08] bg-white/[.02] p-5">
                  <div className="text-[#7CFFB2] font-bold text-sm">Project DEK</div>
                  <div className="text-[10px] text-[#8A8A8F] mt-1">Data Encryption Key</div>
                  <p className="mt-4 text-xs font-sans text-[#8A8A8F] leading-6">
                    Each project receives an isolated 256-bit AES-GCM key. DEKs are encrypted at rest with the Master KEK
                    and bound via AAD to <code className="text-[#EDEDED]">projectId|kekVersion</code>.
                  </p>
                </div>

                <div className="rounded-lg border border-white/[.08] bg-white/[.02] p-5">
                  <div className="text-[#7CFFB2] font-bold text-sm">Secret Ciphertext</div>
                  <div className="text-[10px] text-[#8A8A8F] mt-1">AES-256-GCM + Auth Tag</div>
                  <p className="mt-4 text-xs font-sans text-[#8A8A8F] leading-6">
                    Individual secret values are encrypted with a 12-byte initialization vector (IV) and a 16-byte authentication tag,
                    producing tamper-evident authenticated payloads.
                  </p>
                </div>
              </div>

              {/* AAD Explanation Box */}
              <div className="mt-8 rounded-lg border border-cyan-400/20 bg-cyan-950/10 p-6">
                <h4 className="font-mono text-xs font-bold uppercase text-cyan-300 tracking-wider flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  AAD Anti-Transplantation Guarantee
                </h4>
                <p className="mt-3 text-sm leading-7 text-[#8A8A8F]">
                  Every secret encryption operation incorporates Additional Authenticated Data (AAD) formed by:
                </p>
                <div className="mt-3 font-mono text-xs text-[#EDEDED] bg-black/60 p-3 rounded border border-white/[.08]">
                  AAD = <span className="text-[#7CFFB2]">&#34;projectId | environmentId | secretId | key | version&#34;</span>
                </div>
                <p className="mt-3 text-xs leading-6 text-[#8A8A8F]">
                  If an attacker attempts to copy an encrypted ciphertext from Staging into Production inside the database,
                  the GCM authentication tag check will immediately fail because the target environment ID does not match the AAD.
                  Decryption halts immediately with zero information leakage.
                </p>
              </div>
            </div>

            {/* ── SECTION 3: Browser Zero-Plaintext Rule ──────────────────────── */}
            <div id="zero-plaintext" className="scroll-mt-24 border-t border-white/[.08] pt-20">
              <div className="flex items-center gap-3 font-mono text-xs text-[#7CFFB2] uppercase tracking-[.18em]">
                <ShieldAlert className="w-4 h-4" />
                <span>Section 03</span>
              </div>
              <h2 className="mt-3 text-2xl sm:text-3xl font-medium tracking-tight text-[#EDEDED]">
                Browser Zero-Plaintext Rule (Control Plane Separation)
              </h2>
              <p className="mt-4 text-sm leading-7 text-[#8A8A8F]">
                The web application (<code className="text-[#EDEDED]">apps/kekkai-web</code>) acts strictly as a control plane for metadata,
                RBAC configuration, and audit review. The browser is never granted the capability to view or receive raw secret values.
              </p>

              <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="rounded-lg border border-white/[.08] bg-[#07090B] p-6 space-y-4">
                  <div className="font-mono text-xs text-[#7CFFB2] uppercase tracking-wider font-bold">
                    Web Frontend (Control Plane)
                  </div>
                  <p className="text-xs leading-6 text-[#8A8A8F]">
                    Web sessions (<code className="text-[#EDEDED]">tokenType: &quot;web&quot;</code>) can only manage projects, invite members,
                    rotate service tokens, review HMAC audit ledgers, and approve CLI device logins.
                  </p>
                  <div className="font-mono text-[11px] text-[#8A8A8F] bg-black/40 p-3 rounded border border-white/[.06]">
                    ✓ Views secret key names &amp; version counters<br />
                    ✓ Configures RBAC permissions<br />
                    <span className="text-red-400">✗ Cannot fetch or reveal secret values</span>
                  </div>
                </div>

                <div className="rounded-lg border border-white/[.08] bg-[#07090B] p-6 space-y-4">
                  <div className="font-mono text-xs text-[#7CFFB2] uppercase tracking-wider font-bold">
                    Terminal CLI (Data Plane)
                  </div>
                  <p className="text-xs leading-6 text-[#8A8A8F]">
                    All endpoints that return decrypted secret values (<code className="text-[#EDEDED]">/reveal</code>, <code className="text-[#EDEDED]">/api/sync/pull</code>)
                    enforce the strict <code className="text-[#7CFFB2]">requireCliToken</code> middleware. Web access tokens are rejected with <code className="text-red-400">403 Forbidden</code>.
                  </p>
                  <div className="font-mono text-[11px] text-[#8A8A8F] bg-black/40 p-3 rounded border border-white/[.06]">
                    ✓ Authenticated via RFC 8628 Device Flow<br />
                    ✓ Injects values directly into process RAM<br />
                    ✓ Cryptographically logged before decryption
                  </div>
                </div>
              </div>
            </div>

            {/* ── SECTION 4: Fail-Closed Tamper-Evident Audit Ledger ──────────── */}
            <div id="audit-ledger" className="scroll-mt-24 border-t border-white/[.08] pt-20">
              <div className="flex items-center gap-3 font-mono text-xs text-[#7CFFB2] uppercase tracking-[.18em]">
                <Database className="w-4 h-4" />
                <span>Section 04</span>
              </div>
              <h2 className="mt-3 text-2xl sm:text-3xl font-medium tracking-tight text-[#EDEDED]">
                Fail-Closed Transactional Audit Logging with HMAC Chaining
              </h2>
              <p className="mt-4 text-sm leading-7 text-[#8A8A8F]">
                Security breaches often occur because audit systems fail silently or can be manipulated after an incident.
                Cloak implements cryptographic hash chaining and fail-closed transaction guarantees.
              </p>

              <div className="mt-8 rounded-lg border border-white/[.08] bg-[#07090B] p-6">
                <div className="flex items-center gap-2 font-mono text-xs text-[#7CFFB2] font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>The Fail-Closed Invariant</span>
                </div>
                <p className="mt-3 text-sm leading-7 text-[#8A8A8F]">
                  When a decryption request arrives at <code className="text-[#EDEDED]">/reveal</code>, the audit log row is written
                  <span className="text-[#EDEDED] font-semibold"> inside the database transaction before any secret decryption is attempted</span>.
                  If the audit record cannot be written (database timeout, disk full, or connection drop), the request immediately aborts
                  with <code className="text-red-400">500 Internal Server Error</code>. Zero plaintext is decrypted.
                </p>

                <div className="mt-6 border-t border-white/[.08] pt-6">
                  <div className="font-mono text-xs text-[#EDEDED] font-bold">
                    Cryptographic Hash Chaining Formula
                  </div>
                  <pre className="mt-3 p-4 rounded bg-black/60 border border-white/[.08] font-mono text-xs text-[#8A8A8F] leading-6 overflow-x-auto">
                    <span className="text-[#7CFFB2]">rowHash</span> = SHA256(prevHash + <span className="text-cyan-300">&quot;|&quot;</span> + action + <span className="text-cyan-300">&quot;|&quot;</span> + resourceKey + <span className="text-cyan-300">&quot;|&quot;</span> + timestamp)
                  </pre>
                  <p className="mt-3 text-xs text-[#8A8A8F] leading-6">
                    Because each audit row includes the SHA-256 hash of the preceding record, altering or deleting a historical audit entry
                    breaks the hash chain downstream, providing mathematically verifiable tamper detection.
                  </p>
                </div>
              </div>
            </div>

            {/* ── SECTION 5: RFC 8628 OAuth 2.0 Device Flow ──────────────────── */}
            <div id="device-flow" className="scroll-mt-24 border-t border-white/[.08] pt-20">
              <div className="flex items-center gap-3 font-mono text-xs text-[#7CFFB2] uppercase tracking-[.18em]">
                <Key className="w-4 h-4" />
                <span>Section 05</span>
              </div>
              <h2 className="mt-3 text-2xl sm:text-3xl font-medium tracking-tight text-[#EDEDED]">
                RFC 8628 OAuth 2.0 Device Authorization Flow
              </h2>
              <p className="mt-4 text-sm leading-7 text-[#8A8A8F]">
                Engineers never enter account passwords directly into command line tools. Cloak implements the RFC 8628 Device Code Grant,
                providing seamless browser-verified authentication and secure OS keychain token persistence.
              </p>

              <div className="mt-8 space-y-4 font-mono text-xs">
                <div className="grid grid-cols-[36px_1fr] gap-4 p-4 rounded border border-white/[.08] bg-white/[.02]">
                  <span className="text-[#7CFFB2] font-bold">01</span>
                  <div>
                    <span className="text-[#EDEDED] font-bold">CLI Requests Device Code</span>
                    <p className="text-[#8A8A8F] font-sans text-xs mt-1">
                      CLI sends <code className="text-[#EDEDED]">POST /oauth/device/code</code>. Backend returns an 8-character human-readable code (e.g. <code className="text-[#7CFFB2]">WD9B-4KZ7</code>) and a secret device identifier.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-[36px_1fr] gap-4 p-4 rounded border border-white/[.08] bg-white/[.02]">
                  <span className="text-[#7CFFB2] font-bold">02</span>
                  <div>
                    <span className="text-[#EDEDED] font-bold">Browser Verification &amp; Step-Up Auth</span>
                    <p className="text-[#8A8A8F] font-sans text-xs mt-1">
                      The browser opens to <code className="text-[#EDEDED]">/login/device</code>. The user enters the user code and verifies their password to approve the device.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-[36px_1fr] gap-4 p-4 rounded border border-white/[.08] bg-white/[.02]">
                  <span className="text-[#7CFFB2] font-bold">03</span>
                  <div>
                    <span className="text-[#EDEDED] font-bold">Token Grant &amp; Keychain Storage</span>
                    <p className="text-[#8A8A8F] font-sans text-xs mt-1">
                      CLI receives a short-lived 15-minute access token and a 30-day refresh token, securely encrypted in macOS Keychain, Windows Credential Manager, or Linux Secret Service via Keytar.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Return to Overview CTA ────────────────────────────────────── */}
            <div className="border-t border-white/[.08] pt-16 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div>
                <h4 className="text-lg font-medium text-[#EDEDED]">Ready to secure your deployment pipeline?</h4>
                <p className="text-xs text-[#8A8A8F] mt-1">Deploy Cloak on your own cloud infrastructure in minutes.</p>
              </div>
              <div className="flex items-center gap-3">
                <Link href="/" className="action-ghost">
                  ← Return to home
                </Link>
                <Link href="/register" className="action-primary">
                  Get started
                </Link>
              </div>
            </div>

          </div>
        </section>
      </main>

      {/* ── Footer ───────────────────────────────────────────────────────── */}
      <footer className="relative overflow-hidden border-t border-white/[.08] px-6 pb-8 pt-12">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-5 font-mono text-xs text-[#8A8A8F]">
          <span className="text-[#EDEDED]">cloak</span>
          <div className="flex gap-5">
            <Link href="/">Home</Link>
            <Link href="/working">Architecture</Link>
            <Link href="/#security">Security</Link>
            <Link href="/#cli">CLI</Link>
            <a href="https://github.com/aninda8680/Kekkai">Open source</a>
          </div>
          <span>© 2026 Cloak</span>
        </div>
      </footer>
    </div>
  );
}
