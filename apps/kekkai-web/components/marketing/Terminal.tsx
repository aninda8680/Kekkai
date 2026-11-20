"use client";
import { useEffect, useState } from "react";

const LINES = [
  "$ kekkai auth login",
  "  ✓ Logged in as alex@example.com",
  "$ kekkai init",
  "  ✓ Linked to my-saas-app / production",
  "$ ls -la | grep .env",
  "  (no results)",
  "$ kekkai run -- npm run dev",
  "  ✓ Fetching secrets... 8 injected into memory",
  "  ready → http://localhost:3000",
];

export function Terminal() {
  const [count, setCount] = useState(0);
  const text = LINES.join("\n");

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCount(text.length);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setCount(v => {
        if (v >= text.length) {
          timer = setTimeout(() => setCount(0), 4500);
          return v;
        }
        timer = setTimeout(tick, 18 + Math.random() * 22);
        return v + 1;
      });
    };
    timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, [text.length]);

  const active = text.slice(0, count).split("\n");

  return (
    <div className="overflow-hidden rounded-[6px] border border-white/[.1] bg-[#0d0d0e] shadow-[0_0_0_1px_rgba(255,255,255,.04),0_24px_64px_rgba(0,0,0,.55)]">
      {/* Title bar */}
      <div className="flex h-10 items-center gap-2 border-b border-white/[.08] px-4">
        <i className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
        <i className="h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
        <i className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
        <span className="ml-auto font-mono text-[10px] text-[#8A8A8F]">kekkai — zsh</span>
      </div>
      {/* Body — fixed height so layout never jumps */}
      <pre className="h-[280px] overflow-x-auto p-5 font-mono text-[11px] leading-[1.85] text-[#EDEDED] md:h-[320px] md:p-7 md:text-[13px]">
        {active.map((line, i) => (
          <span key={i} className="block">
            {line.startsWith("  ✓") ? (
              <span className="text-[#7CFFB2]">{line}</span>
            ) : line.startsWith("  →") || line.startsWith("  ready") ? (
              <span className="text-[#8A8A8F]">{line}</span>
            ) : line.startsWith("  (") ? (
              <span className="text-[#8A8A8F] opacity-60">{line}</span>
            ) : (
              line
            )}
          </span>
        ))}
        {/* blinking caret — only show while still typing */}
        {count < text.length && (
          <span className="inline-block h-[0.9em] w-[7px] translate-y-[1px] animate-pulse bg-[#7CFFB2] align-middle" />
        )}
      </pre>
    </div>
  );
}
