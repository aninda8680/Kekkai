import type { Metadata } from "next";
import Link from "next/link";
import { CliSetupClient } from "@/app/dashboard/cli/CliSetupClient";
import { MarketingNav } from "@/components/marketing/MarketingNav";

export const metadata: Metadata = {
  title: "CLI Docs | Cloak",
  description: "Public CLI reference for installing, authenticating, and using Cloak's encrypted vault.",
};

export default function PublicCliPage() {
  return (
    <div className="dark min-h-screen bg-[#0A0A0B] text-[#EDEDED]">
      <MarketingNav />

      <main className="mx-auto max-w-[1120px] px-6 pb-24 pt-32 md:pt-40">
        <div className="mb-10 max-w-3xl">
          <p className="font-mono text-[11px] uppercase tracking-[.16em] text-[#7CFFB2]">Documentation</p>
          <h1 className="mt-4 text-4xl font-medium tracking-[-.05em] md:text-5xl">Cloak CLI</h1>
          <p className="mt-5 text-sm leading-7 text-[#8A8A8F] md:text-base">
            Install the CLI, connect your terminal, and manage encrypted secrets from your shell.
            You can read these docs without an account.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <code className="rounded border border-white/[.12] bg-white/[.03] px-4 py-3 font-mono text-xs text-[#7CFFB2]">
              npm install -g cloak-env
            </code>
            <Link href="/register" className="action-primary">Get started</Link>
          </div>
        </div>

        <CliSetupClient />
      </main>
    </div>
  );
}
