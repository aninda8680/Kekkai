"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { useReducedMotion } from "./useReducedMotion";

const LINES = [
  "$ cloak-env auth login",
  "  ✓ Logged in as alex@example.com",
  "$ cloak-env init",
  "  ✓ Linked to my-saas-app / production",
  "$ ls -la | grep .env",
  "  (no results)",
  "$ cloak-env run -- npm run dev",
  "  ✓ Fetching secrets... 8 injected into memory",
  "  ready → http://localhost:3000",
];

const FULL_TEXT = LINES.join("\n");

export function Terminal() {
  const [count, setCount] = useState(0);
  const reducedMotion = useReducedMotion();
  const isHoveredRef = useRef(false);

  const restartRef = useRef<() => void>(() => {});

  const handleReplay = useCallback(() => {
    restartRef.current();
  }, []);

  useEffect(() => {
    if (reducedMotion) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    let current = 0;

    function startTyping() {
      if (cancelled) return;
      setCount(0);

      current = 0;
      const tick = () => {
        if (cancelled) return;
        current++;
        setCount(current);

        if (current < FULL_TEXT.length) {
          timer = setTimeout(tick, 18 + Math.random() * 22);
        } else {
          // Finished typing all lines. Keep full text visible.
          // Pause 6 seconds before restarting, but hold if user is hovering to read.
          const checkAndRestart = () => {
            if (cancelled) return;
            if (isHoveredRef.current) {
              timer = setTimeout(checkAndRestart, 1000);
            } else {
              timer = setTimeout(startTyping, 400);
            }
          };
          timer = setTimeout(checkAndRestart, 6000);
        }
      };

      timer = setTimeout(tick, 500);
    }

    restartRef.current = () => {
      if (timer) clearTimeout(timer);
      startTyping();
    };

    timer = setTimeout(startTyping, 0);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        // If tab was backgrounded and woke up with 0 characters, ensure typing continues
        if (current === 0) {
          restartRef.current();
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      restartRef.current = () => {};
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [reducedMotion]);

  const visibleCount = reducedMotion ? FULL_TEXT.length : count;
  const active = FULL_TEXT.slice(0, visibleCount).split("\n");

  return (
    <div
      onMouseEnter={() => { isHoveredRef.current = true; }}
      onMouseLeave={() => { isHoveredRef.current = false; }}
      className="overflow-hidden rounded-[6px] border border-white/[.1] bg-[#0d0d0e] shadow-[0_0_0_1px_rgba(255,255,255,.04),0_24px_64px_rgba(0,0,0,.55)]"
    >
      {/* Title bar */}
      <div className="flex h-10 items-center gap-2 border-b border-white/[.08] px-4">
        <i className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
        <i className="h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
        <i className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
        <div className="ml-auto flex items-center gap-3">
          <button
            type="button"
            onClick={handleReplay}
            title="Replay terminal demo"
            className="flex items-center gap-1 font-mono text-[10px] text-[#8A8A8F] transition-colors hover:text-[#EDEDED]"
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span>replay</span>
          </button>
          <span className="font-mono text-[10px] text-[#8A8A8F]">cloak-env — zsh</span>
        </div>
      </div>
      {/* Body — fixed height so layout never jumps */}
      <pre className="h-[280px] overflow-x-auto p-5 font-mono text-[11px] leading-[1.85] text-[#EDEDED] md:h-[320px] md:p-7 md:text-[13px]">
        {active.map((line, i) => {
          const isLastLine = i === active.length - 1;
          return (
            <span key={i} className="block min-h-[1.85em]">
              {line.startsWith("  ✓") ? (
                <span className="text-[#7CFFB2]">{line}</span>
              ) : line.startsWith("  →") || line.startsWith("  ready") ? (
                <span className="text-[#8A8A8F]">{line}</span>
              ) : line.startsWith("  (") ? (
                <span className="text-[#8A8A8F] opacity-60">{line}</span>
              ) : (
                line
              )}
              {isLastLine && (
                <span
                  className="ml-0.5 inline-block h-[0.9em] w-[7px] translate-y-[1px] animate-pulse bg-[#7CFFB2] align-middle"
                  aria-hidden="true"
                />
              )}
            </span>
          );
        })}
      </pre>
    </div>
  );
}
