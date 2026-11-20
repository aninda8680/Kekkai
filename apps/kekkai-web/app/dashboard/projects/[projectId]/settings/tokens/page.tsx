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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-primary">
        <div>
          <h2 className="text-base font-display font-extrabold uppercase tracking-tight text-text-primary">
            Service Tokens &amp; CI/CD Machine Access
          </h2>
          <p className="text-text-secondary text-xs font-sans mt-0.5">
            Service tokens are read-only and scoped to a single environment for secure CI/CD pipelines.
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
