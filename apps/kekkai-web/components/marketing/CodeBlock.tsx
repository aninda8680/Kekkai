export function CodeBlock({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <pre className={`overflow-x-auto border border-white/[.08] bg-white/[.025] p-5 font-mono text-xs leading-7 ${className}`}>{children}</pre>;
}
