import React from 'react';

export function ProviderMark({
  provider,
  className = 'w-4 h-4',
}: {
  provider: 'vercel' | 'render';
  className?: string;
}) {
  if (provider === 'vercel') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden="true"
      >
        <path d="M12 3.25 21.5 19.75H2.5L12 3.25Z" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M5 5h6.5a5.5 5.5 0 0 1 0 11H8.5V19H5V5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="17" cy="17" r="2.25" fill="currentColor" />
    </svg>
  );
}
