import type { LoadCloakEnvOptions } from './index.js';

export interface RegisterCloakEnvOptions extends LoadCloakEnvOptions {
  required?: boolean;
}

export async function registerCloakEnv(options?: RegisterCloakEnvOptions): Promise<void> {
  if (typeof process === 'undefined' || process.env.NEXT_RUNTIME === 'edge' || !process.versions?.node) return;
  if (!options?.required && !(options?.token ?? process.env.CLOAK_ENV_TOKEN)?.trim()) return;

  const { loadCloakEnv } = await import('./index.js');
  await loadCloakEnv(options);
}
