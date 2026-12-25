import Link from "next/link";
import { CloudBridgesShowcase } from "@/components/marketing/CloudBridgesShowcase";
import { CopyPill } from "@/components/marketing/CopyPill";
import { DashboardPreview } from "@/components/marketing/DashboardPreview";
import { EnvironmentPerimeter } from "@/components/marketing/EnvironmentPerimeter";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { Reveal, SectionLabel } from "@/components/marketing/Reveal";
import { RoleMatrix } from "@/components/marketing/RoleMatrix";
import { Terminal } from "@/components/marketing/Terminal";

function Github({ className }: { className?: string }) {
  return <span aria-hidden className={className}>○</span>;
}

const commands = [
  ["auth login",   "Authenticate with your vault"],
  ["init",         "Link a local project"],
  ["push",         "Encrypt environment into vault"],
  ["pull",         "Fetch encrypted local backup"],
  ["run",          "Inject values into process"],
  ["get",          "Read one secret value"],
  ["list",         "List keys in environment"],
  ["history",      "Inspect version history"],
  ["rollback",     "Restore earlier secret version"],
  ["env protect",  "Lock production environment changes"],
  ["token create", "Create scoped CI token"],
  ["scan",         "Find exposed local secrets"],
];

function Step({
  number,
  title,
  body,
  code,
}: {
  number: string;
  title: string;
  body: string;
  code: string;
}) {
  return (
    <div className="grid grid-cols-[64px_1fr] gap-6 border-t border-white/[.08] py-10 first:border-t-0 md:grid-cols-[180px_1fr] md:py-16">
      <span className="font-mono text-3xl tracking-[-.06em] text-[#8A8A8F] md:sticky md:top-32 md:self-start md:text-5xl">
        {number}
      </span>
      <div>
        <h3 className="text-xl tracking-[-.03em]">{title}</h3>
        <p className="mt-3 max-w-lg text-sm leading-6 text-[#8A8A8F]">{body}</p>
        <pre className="mt-6 inline-block border border-white/[.08] bg-white/[.025] px-4 py-3 font-mono text-xs text-[#EDEDED]">
          <span className="text-[#7CFFB2]">$ </span>{code}
        </pre>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#0A0A0B] text-[#EDEDED]">
      <MarketingNav />

      <main>
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section className="mx-auto max-w-[1120px] px-6 pb-24 pt-40 md:pb-36 md:pt-52">
          <div className="max-w-4xl">
            <p className="mb-7 font-mono text-[11px] uppercase tracking-[.16em] text-[#7CFFB2]">
              Self-hosted secret vault
            </p>
            <h1 className="hero-title font-tomorrow max-w-4xl text-[clamp(2.75rem,7.2vw,6rem)] font-medium leading-[1.02] tracking-[-.035em]">
              <span>Your secrets, encrypted.</span>
              <span>Your disk, clean.</span>
            </h1>
            <p className="mt-8 max-w-2xl text-base leading-7 text-[#8A8A8F] md:text-lg">
              Cloak replaces .env files with an encrypted vault and injects
              secrets straight into process memory. Open source, runs on your
              infrastructure.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link className="action-primary" href="/register">Get started</Link>
              <Link className="action-ghost" href="/cli">
                Read the CLI docs <span aria-hidden>→</span>
              </Link>
            </div>
            <div className="mt-7">
              <CopyPill value="npm install -g cloak-env" />
            </div>
          </div>

          {/* Terminal — full width, constrained height */}
          <div className="mt-16 md:mt-20">
            <Terminal />
          </div>
        </section>

        {/* ── Before / After ───────────────────────────────────────────── */}
        <section id="how-it-works" className="section-border">
          <Reveal className="mx-auto grid max-w-[1120px] grid-cols-1 gap-0 px-6 py-24 md:grid-cols-2 md:py-40">
            <div className="border-b border-white/[.08] px-0 py-9 md:border-b-0 md:border-r md:py-0 md:pr-14">
              <SectionLabel>Before</SectionLabel>
              <pre className="mt-8 overflow-hidden font-mono text-xs leading-7 text-[#8A8A8F]">
                <span className="text-[#EDEDED]">DATABASE_URL</span>=postgres://••••{"\n"}
                <span className="text-[#EDEDED]">STRIPE_SECRET_KEY</span>=sk_live_••••{"\n"}
                <span className="text-[#EDEDED]">JWT_SECRET</span>=••••{"\n"}
                {"\n"}
                <span className="border border-red-300/20 bg-red-400/10 px-2 py-1 text-red-300/80">
                  committed to git
                </span>
              </pre>
              <p className="mt-10 max-w-sm text-sm text-[#8A8A8F]">
                Plaintext files spread credentials through every checkout.
              </p>
            </div>
            <div className="px-0 py-9 md:py-0 md:pl-14">
              <SectionLabel>After</SectionLabel>
              <pre className="mt-8 font-mono text-xs leading-7">
                <span className="text-[#7CFFB2]">DATABASE_URL</span>{"  "}••••••••{"\n"}
                <span className="text-[#7CFFB2]">STRIPE_SECRET_KEY</span>{"  "}••••••••{"\n"}
                <span className="text-[#7CFFB2]">JWT_SECRET</span>{"  "}••••••••{"\n"}
                {"\n"}
                <span className="text-[#8A8A8F]">v4&nbsp;&nbsp; encrypted&nbsp;&nbsp; audited</span>
              </pre>
              <p className="mt-10 max-w-sm text-sm text-[#8A8A8F]">
                Keys are encrypted at rest and injected only at runtime.
              </p>
            </div>
          </Reveal>
        </section>

        {/* ── How it works (steps) ─────────────────────────────────────── */}
        <section id="workflow" className="section-border scroll-mt-16">
          <div className="mx-auto max-w-[1120px] px-6 py-24 md:py-40">
            <Reveal>
              <SectionLabel>How it works</SectionLabel>
              <h2 className="section-title mt-6">One workflow. No plaintext drift.</h2>
            </Reveal>
            <div className="mt-16">
              <Step
                number="01"
                title="Push"
                body="Encrypt your .env and store its ciphertext in the vault."
                code="cloak-env push"
              />
              <Step
                number="02"
                title="Share"
                body="Invite teammates. Give CI only scoped, read-only access."
                code="cloak-env team invite jane@example.com"
              />
              <Step
                number="03"
                title="Run"
                body="Start your app with values held in process memory only."
                code="cloak-env run -- npm run dev"
              />
            </div>
          </div>
        </section>

        {/* ── Environment isolation ───────────────────────────────────── */}
        <div className="section-border">
          <EnvironmentPerimeter />
        </div>

        {/* ── Cloud Secret Bridges (Vercel & Render) ──────────────────── */}
        <div className="section-border">
          <CloudBridgesShowcase />
        </div>

        {/* ── Security model ───────────────────────────────────────────── */}
        <section id="security" className="section-border scroll-mt-16">
          <div className="mx-auto grid max-w-[1120px] gap-16 px-6 py-24 md:grid-cols-[.9fr_1.1fr] md:gap-24 md:py-40">
            <Reveal>
              <SectionLabel>Security model</SectionLabel>
              {/* Architecture SVG — properly scaled and centred */}
              <div className="mt-10 w-full overflow-hidden rounded border border-white/[.06] bg-white/[.02] p-6">
                <svg
                  viewBox="0 0 420 200"
                  className="w-full"
                  aria-label="Browser connects to API (metadata only); API connects to CLI (decrypts)"
                >
                  {/* Connecting lines */}
                  <line x1="96" y1="100" x2="168" y2="100" stroke="#7CFFB2" strokeWidth="1" strokeDasharray="4 3" />
                  <line x1="252" y1="100" x2="324" y2="100" stroke="#7CFFB2" strokeWidth="1" strokeDasharray="4 3" />
                  {/* Arrow heads */}
                  <polygon points="168,96 178,100 168,104" fill="#7CFFB2" />
                  <polygon points="324,96 334,100 324,104" fill="#7CFFB2" />
                  {/* Boxes */}
                  <rect x="10"  y="68" width="86" height="64" rx="2" fill="none" stroke="rgba(255,255,255,.18)" />
                  <rect x="178" y="68" width="74" height="64" rx="2" fill="none" stroke="rgba(255,255,255,.18)" />
                  <rect x="334" y="68" width="76" height="64" rx="2" fill="none" stroke="rgba(255,255,255,.18)" />
                  {/* Labels */}
                  <text x="53"  y="98"  fill="#EDEDED" fontSize="12" fontFamily="monospace" textAnchor="middle">Browser</text>
                  <text x="215" y="98"  fill="#EDEDED" fontSize="12" fontFamily="monospace" textAnchor="middle">API</text>
                  <text x="372" y="98"  fill="#EDEDED" fontSize="12" fontFamily="monospace" textAnchor="middle">CLI</text>
                  {/* Sub-labels */}
                  <text x="53"  y="150" fill="#8A8A8F" fontSize="9" fontFamily="monospace" textAnchor="middle">metadata only</text>
                  <text x="215" y="150" fill="#7CFFB2" fontSize="9" fontFamily="monospace" textAnchor="middle">enforces RBAC</text>
                  <text x="372" y="150" fill="#8A8A8F" fontSize="9" fontFamily="monospace" textAnchor="middle">decrypts</text>
                </svg>
              </div>
            </Reveal>

            <Reveal delay={0.08} className="space-y-10 md:pt-6">
              <div>
                <SectionLabel>Envelope encryption</SectionLabel>
                <p className="mt-3 text-sm leading-7 text-[#8A8A8F]">
                  AES-256-GCM. Per-project DEK wrapped by a master KEK. AAD
                  binds ciphertext to its project, environment, and version.
                </p>
              </div>
              <div>
                <SectionLabel>Browser never sees values</SectionLabel>
                <p className="mt-3 text-sm leading-7 text-[#8A8A8F]">
                  The dashboard is a control plane. Only the CLI can decrypt.
                  No <code className="text-[#EDEDED]">getSecretValue()</code> exists in the frontend.
                </p>
              </div>
              <div>
                <SectionLabel>Audit-first</SectionLabel>
                <p className="mt-3 text-sm leading-7 text-[#8A8A8F]">
                  Each decryption enters an HMAC-SHA256 chain first. If
                  logging fails, decryption halts. No silent reads.
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Dashboard preview ────────────────────────────────────────── */}
        <section className="section-border">
          <div className="mx-auto max-w-[1120px] px-6 py-24 md:py-40">
            <Reveal>
              <SectionLabel>Dashboard</SectionLabel>
              <h2 className="section-title mt-6">Control the vault. Not the values.</h2>
              <DashboardPreview />
              <p className="mt-5 text-center font-mono text-[11px] uppercase tracking-[.12em] text-[#8A8A8F]">
                Metadata in the browser. Values in the terminal.
              </p>
            </Reveal>
          </div>
        </section>

        {/* ── Teams + CI ───────────────────────────────────────────────── */}
        <section className="section-border">
          <div className="mx-auto grid max-w-[1120px] gap-16 px-6 py-24 md:grid-cols-2 md:py-40">
            <Reveal>
              <SectionLabel>Teams</SectionLabel>
              <h2 className="section-title mt-6">Small permissions surface.</h2>
              <RoleMatrix />
            </Reveal>
            <Reveal delay={0.08}>
              <SectionLabel>CI</SectionLabel>
              <pre className="mt-10 overflow-x-auto border border-white/[.08] bg-white/[.025] p-5 font-mono text-xs leading-7 text-[#8A8A8F]">
                <span className="text-[#EDEDED]">env:</span>{"\n"}
                {"  "}<span className="text-[#7CFFB2]">CLOAK_ENV_TOKEN</span>{": ${{ secrets.CLOAK_ENV_TOKEN }}"}{"\n"}
                <span className="text-[#EDEDED]">steps:</span>{"\n"}
                {"  "}- run: <span className="text-[#EDEDED]">cloak-env run -- npm test</span>
              </pre>
              <p className="mt-5 text-sm leading-6 text-[#8A8A8F]">
                Service tokens are environment-scoped, read-only, and expire
                within 90 days.
              </p>
            </Reveal>
          </div>
        </section>

        {/* ── Command index ────────────────────────────────────────────── */}
        <section id="cli" className="section-border scroll-mt-16">
          <div className="mx-auto max-w-[1120px] px-6 py-24 md:py-40">
            <Reveal>
              <SectionLabel>Command index</SectionLabel>
              <h2 className="section-title mt-6">Everything stays in the terminal.</h2>
              <div className="mt-12 grid border-t border-white/[.08] md:grid-cols-2">
                {commands.map(([command, description]) => (
                  <CopyPill
                    key={command}
                    compact
                    value={`cloak-env ${command}`}
                    description={description}
                  />
                ))}
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── CTA / self-hosted ────────────────────────────────────────── */}
        <section className="section-border">
          <Reveal className="mx-auto max-w-[1120px] px-6 py-32 text-center md:py-44">
            <SectionLabel>Self-hosted</SectionLabel>
            <h2 className="mx-auto mt-7 max-w-3xl text-3xl tracking-[-.04em] md:text-5xl">
              Run it on your own infrastructure. Your data never leaves your servers.
            </h2>
            <p className="mt-7 font-mono text-xs text-[#8A8A8F]">
              Next.js&nbsp;&nbsp; Express&nbsp;&nbsp; PostgreSQL&nbsp;&nbsp; Redis&nbsp;&nbsp; Prisma
            </p>
            <Link href="/register" className="action-primary mt-10 inline-flex">
              Get started
            </Link>
          </Reveal>
        </section>
      </main>

      <footer className="relative overflow-hidden border-t border-white/[.08] px-6 pb-8 pt-12">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-5 font-mono text-xs text-[#8A8A8F]">
          <span className="text-[#EDEDED]">cloak</span>
          <div className="flex gap-5">
            <Link href="/#workflow">How it works</Link>
            <Link href="/working">Architecture</Link>
            <Link href="#security">Security</Link>
            <Link href="#cli">CLI</Link>
            <a href="https://github.com/aninda8680/Kekkai">
              <Github className="inline h-3.5 w-3.5" /> Open source
            </a>
          </div>
          <span>© 2026 Cloak</span>
        </div>
        <div
          aria-hidden
          className="pointer-events-none mt-8 translate-y-[38%] text-center text-[20vw] font-medium leading-none tracking-[-.08em] text-white/[.04]"
        >
          cloak
        </div>
      </footer>
    </div>
  );
}

