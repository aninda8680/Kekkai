'use client';

import React, { useEffect, useState } from 'react';

export function getAppTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = localStorage.getItem('cloak_theme') || localStorage.getItem('theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {}
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function setAppTheme(newTheme: 'light' | 'dark') {
  if (typeof window === 'undefined') return;
  if (newTheme === 'dark') {
    document.documentElement.classList.add('dark');
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.classList.remove('dark');
    document.documentElement.setAttribute('data-theme', 'light');
  }

  try {
    localStorage.setItem('cloak_theme', newTheme);
    localStorage.setItem('theme', newTheme);
  } catch {}

  document.cookie = `cloak_theme=${newTheme}; path=/; max-age=31536000; SameSite=Lax`;
  window.dispatchEvent(new CustomEvent('cloak-theme-change', { detail: newTheme }));
}

interface ThemeToggleProps {
  className?: string;
  compact?: boolean;
}

export function ThemeToggle({ className = '', compact = false }: ThemeToggleProps) {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setTheme(getAppTheme());

    const handleSync = (e?: Event) => {
      const customDetail = (e as CustomEvent)?.detail;
      if (customDetail === 'dark' || customDetail === 'light') {
        setTheme(customDetail);
      } else {
        setTheme(getAppTheme());
      }
    };

    window.addEventListener('cloak-theme-change', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('cloak-theme-change', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    setAppTheme(nextTheme);
  };

  if (!mounted) {
    return (
      <button
        type="button"
        aria-label="Toggle theme"
        className={`h-8 px-2.5 bg-bg-surface border border-border-primary text-text-secondary font-mono text-xs flex items-center gap-1.5 pixel-corners opacity-0 pointer-events-none ${className}`}
      >
        <span className="w-3.5 h-3.5" />
      </button>
    );
  }

  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode (white background, black text)' : 'Switch to dark mode (black background, white text)'}
      className={`h-8 px-2 sm:px-2.5 bg-bg-surface hover:bg-bg-secondary text-text-secondary hover:text-text-primary border border-border-primary hover:border-brand-primary/50 transition-all font-mono text-xs font-bold uppercase flex items-center gap-1.5 pixel-corners cursor-pointer active:translate-y-0.5 select-none ${className}`}
    >
      {isDark ? (
        <>
          {/* Sun icon for dark mode (click to switch to light) */}
          <svg className="w-3.5 h-3.5 text-accent-yellow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
            />
          </svg>
          {!compact && <span className="hidden sm:inline text-[11px] tracking-wider">LIGHT</span>}
        </>
      ) : (
        <>
          {/* Moon icon for light mode (click to switch to dark) */}
          <svg className="w-3.5 h-3.5 text-brand-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
            />
          </svg>
          {!compact && <span className="hidden sm:inline text-[11px] tracking-wider">DARK</span>}
        </>
      )}
    </button>
  );
}
