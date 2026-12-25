interface IntegrationContext {
  id: string;
  projectId: string;
  environmentId: string;
  provider: 'vercel' | 'render';
}

export function integrationTokenAad({ id, projectId, environmentId, provider }: IntegrationContext): Buffer {
  return Buffer.from([id, projectId, environmentId, provider].join('|'), 'utf8');
}
