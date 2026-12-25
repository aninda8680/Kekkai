import type { FetchCloakEnvOptions, LoadCloakEnvOptions } from './index.js';
import type { RegisterCloakEnvOptions } from './next.js';

export async function fetchCloakEnv(_options?: FetchCloakEnvOptions): Promise<Record<string, string>> {
  throw new Error('CLOAK-ENV SDK requires the Node.js runtime.');
}

export async function loadCloakEnv(_options?: LoadCloakEnvOptions): Promise<string[]> {
  throw new Error('CLOAK-ENV SDK requires the Node.js runtime.');
}

export function clearCloakEnvCache(): void {}

export async function registerCloakEnv(_options?: RegisterCloakEnvOptions): Promise<void> {}
