"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const sectionLinks = [
  { href: "/#workflow", label: "How it works" },
  { href: "/#security", label: "Security" },
  { href: "/#cli", label: "CLI" },
];

export function MarketingNav() {
  const onArchitecturePage = usePathname() === "/working";
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const updateScroll = () => setScrolled(window.scrollY > 24);
    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    return () => window.removeEventListener("scroll", updateScroll);
  }, []);

  return (
    <header className={`fixed inset-x-0 top-0 z-30 transition-all duration-300 ${scrolled || menuOpen ? "border-b border-white/[.08] bg-[#0A0A0B]/95 backdrop-blur-md" : ""}`}>
      <nav aria-label="Main navigation" className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-6">
        <Link href="/" className="font-mono text-sm text-[#EDEDED]" onClick={() => setMenuOpen(false)}>cloak</Link>

        <div className="hidden items-center gap-7 font-mono text-xs text-[#8A8A8F] md:flex">
          {sectionLinks.map(({ href, label }) => <Link key={href} href={href}>{label}</Link>)}
          <Link
            href="/working"
            aria-current={onArchitecturePage ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 transition-colors ${onArchitecturePage ? "border-[#7CFFB2]/40 bg-[#7CFFB2]/10 text-[#7CFFB2]" : "border-white/[.14] bg-white/[.04] text-[#EDEDED] hover:border-white/[.3]"}`}
          >
            Architecture <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs">
          <a
            href="https://github.com/aninda8680/Kekkai"
            aria-label="Cloak on GitHub"
            title="Cloak on GitHub"
            className="rounded p-1 text-[#8A8A8F] transition-colors hover:text-[#EDEDED]"
          >
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 16 16" fill="currentColor">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 018 3.83c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.14.46.55.38C13.71 14.53 16 11.54 16 8c0-4.42-3.58-8-8-8z" />
            </svg>
          </a>
          <Link href="/login" className="hidden text-[#8A8A8F] sm:inline">Sign in</Link>
          <Link href="/register" className="rounded-[5px] bg-[#EDEDED] px-3 py-2 text-[#0A0A0B] transition-transform hover:-translate-y-px">Get started</Link>
          <button
            type="button"
            className="rounded border border-white/[.1] px-3 py-2 text-[#EDEDED] md:hidden"
            aria-controls="mobile-marketing-nav"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div id="mobile-marketing-nav" className="border-t border-white/[.08] px-6 pb-5 pt-3 font-mono text-sm text-[#EDEDED] md:hidden">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-1">
            {sectionLinks.map(({ href, label }) => (
              <Link key={href} href={href} className="py-2" onClick={() => setMenuOpen(false)}>{label}</Link>
            ))}
            <Link
              href="/working"
              aria-current={onArchitecturePage ? "page" : undefined}
              className={`mt-2 inline-flex w-fit items-center gap-2 rounded border px-3 py-2 ${onArchitecturePage ? "border-[#7CFFB2]/40 bg-[#7CFFB2]/10 text-[#7CFFB2]" : "border-white/[.14] bg-white/[.04]"}`}
              onClick={() => setMenuOpen(false)}
            >
              Architecture <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            <Link href="/login" className="py-2 sm:hidden" onClick={() => setMenuOpen(false)}>Sign in</Link>
          </div>
        </div>
      )}
    </header>
  );
}
