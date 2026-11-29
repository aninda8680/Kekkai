import React from 'react';
import Link from 'next/link';
import { getServiceTokens, getEnvironments } from '@/app/actions';
import { TokensClient } from './TokensClient';

export default async function ServiceTokensPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  
  const [tokens, environments] = await Promise.all([
    getServiceTokens(projectId),
    getEnvironments(projectId),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--d-border)]">
        <div>
          <h2 className="text-sm font-semibold text-[var(--d-text)]">
            Service Tokens &amp; CI/CD Access
          </h2>
          <p className="text-[var(--d-muted)] text-xs mt-0.5">
            Service tokens are read-only and scoped to a single environment for CI/CD pipelines.
          </p>
        </div>
      </div>

      <TokensClient 
        projectId={projectId} 
        initialTokens={Array.isArray(tokens) ? tokens : []} 
        environments={Array.isArray(environments) ? environments : []} 
      />
    </div>
  );
}
