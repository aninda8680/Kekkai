'use client';

import React, { useState, useEffect, useRef } from 'react';
import { copyToClipboard } from './copy-utils';

export interface CopyCliButtonProps {
  command: string;
  secretKey?: string;
  id?: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  variant?: 'badge' | 'compact';
  title?: string;
  'aria-label'?: string;
}

export function CopyCliButton({
  command,
  secretKey,
  id,
  label = 'Copy CLI cmd',
  copiedLabel = 'Copied!',
  className,
  variant = 'badge',
  title,
  'aria-label': ariaLabel,
}: CopyCliButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const success = await copyToClipboard(command);
    if (success) {
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2000);
    }
  };

  const elementId = id || (secretKey ? `copy-cli-${secretKey}` : undefined);
  const elementAriaLabel =
    ariaLabel ||
    (secretKey ? `Copy CLI command to get ${secretKey}` : `Copy CLI command: ${command}`);

  if (variant === 'compact') {
    return (
      <button
        type="button"
        id={elementId}
        data-command={command}
        onClick={handleCopy}
        className={
          className ||
          `px-2.5 py-1 text-[11px] font-mono rounded border transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 select-none ${
            copied
              ? 'bg-[var(--d-accent-soft)] text-[var(--d-accent)] border-[var(--d-accent-border)]'
              : 'bg-[var(--d-elevated)] hover:bg-[var(--d-surface)] text-[var(--d-text)] border-[var(--d-border)] hover:border-[var(--d-border-strong)]'
          }`
        }
        aria-label={elementAriaLabel}
        title={title || (copied ? 'Copied to clipboard!' : `Copy: ${command}`)}
      >
        {copied ? (
          <svg className="w-3 h-3 text-[var(--d-accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
          </svg>
        ) : (
          <svg className="w-3 h-3 text-[var(--d-muted)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
        )}
        <span>{copied ? copiedLabel : label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      id={elementId}
      data-command={command}
      onClick={handleCopy}
      className={
        className ||
        `copy-cli-btn px-2.5 py-1 text-xs font-mono rounded border transition-colors flex items-center gap-1.5 cursor-pointer select-none ${
          copied
            ? 'bg-[var(--d-accent-soft)] text-[var(--d-accent)] border-[var(--d-accent-border)]'
            : 'text-[var(--d-text)] bg-[var(--d-elevated)] hover:bg-[var(--d-surface)] border-[var(--d-border)] hover:border-[var(--d-border-strong)]'
        }`
      }
      aria-label={elementAriaLabel}
      title={title || (copied ? 'Copied to clipboard!' : `Copy: ${command}`)}
    >
      {copied ? (
        <svg className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
        </svg>
      ) : (
        <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
        </svg>
      )}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}

export default CopyCliButton;
