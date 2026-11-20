"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

const SEQUENCE = [
  { text: "$ cloak-env run npm run dev", type: "cmd" as const,     delay: 0    },
  { text: "→ authenticating",           type: "system" as const,  delay: 1000 },
  { text: "→ loading environment",      type: "system" as const,  delay: 800  },
  { text: "→ injecting secrets",        type: "system" as const,  delay: 800  },
  { text: "→ starting process",         type: "system" as const,  delay: 700  },
  { text: "✓ development server running", type: "success" as const, delay: 500 },
];

export function HeroTerminal() {
  const [visibleCount, setVisibleCount] = useState(0);
  const [typedText, setTypedText]       = useState("");
  const [isTyping, setIsTyping]         = useState(true);

  useEffect(() => {
    let cancelled = false;

    const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

    async function runSequence() {
      // 1. Type the command character by character
      setTypedText("");
      setIsTyping(true);
      setVisibleCount(0);

      const cmd = SEQUENCE[0].text;
      for (let i = 0; i <= cmd.length; i++) {
        if (cancelled) return;
        setTypedText(cmd.slice(0, i));
        await sleep(42);
      }

      setIsTyping(false);
      setVisibleCount(1);

      // 2. Reveal subsequent lines one by one
      for (let i = 1; i < SEQUENCE.length; i++) {
        await sleep(SEQUENCE[i].delay);
        if (cancelled) return;
        setVisibleCount(i + 1);
      }

      // 3. Pause then restart
      await sleep(5000);
      if (!cancelled) runSequence();
    }

    runSequence();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="w-full overflow-hidden rounded-[6px] border border-white/[.1] bg-[#0d0d0e] font-mono text-sm shadow-[0_0_0_1px_rgba(255,255,255,.04),0_24px_64px_rgba(0,0,0,.55)]">
      {/* Title bar */}
      <div className="flex h-10 items-center gap-2 border-b border-white/[.08] px-4">
        <i className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
        <i className="h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
        <i className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
        <span className="ml-auto text-[10px] text-[#8A8A8F]">cloak-env — zsh</span>
      </div>

      {/* Body */}
      <div className="min-h-[260px] p-6 text-left md:p-8">
        {/* Command line being typed */}
        <div className="text-[#EDEDED]">
          <span className="mr-2 text-[#7CFFB2] font-bold">~</span>
          {isTyping ? (
            <>
              {typedText}
              <motion.span
                animate={{ opacity: [1, 0] }}
                transition={{ repeat: Infinity, duration: 0.75, ease: "linear" }}
                className="inline-block h-[0.9em] w-[7px] translate-y-[1px] bg-[#7CFFB2] align-middle"
              />
            </>
          ) : (
            SEQUENCE[0].text
          )}
        </div>

        {/* Output lines */}
        <AnimatePresence>
          {visibleCount > 1 && (
            <div className="mt-3 space-y-1.5">
              {SEQUENCE.slice(1, visibleCount).map((line, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className={
                    line.type === "success"
                      ? "mt-3 text-[#7CFFB2]"
                      : "text-[#8A8A8F]"
                  }
                >
                  {line.text}
                </motion.div>
              ))}
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

