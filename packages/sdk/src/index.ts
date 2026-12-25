import { createHash } from 'node:crypto';

export interface FetchCloakEnvOptions {
  token?: string;
  host?: string;
  environmentId?: string;
  ttlMs?: number;
  timeoutMs?: number;
  staleIfError?: boolean;
}

export interface LoadCloakEnvOptions extends FetchCloakEnvOptions {
  override?: boolean;
}

type Secrets = Record<string, string>;
type CacheEntry = { secrets: Secrets; fetchedAt: number };

const DEFAULT_HOST = 'https://cloak-env.onrender.com';
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CacheEntry>>();

class TransientPullError extends Error {}

function nodeEnv(): NodeJS.ProcessEnv {
  if (typeof process === 'undefined' || !process.versions?.node || process.env.NEXT_RUNTIME === 'edge') {
    throw new Error('CLOAK-ENV SDK requires the Node.js runtime.');
  }
  return process.env;
}

function normalizeHost(host: string): string {
  try {
    const url = new URL(host);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) {
      return url.href.replace(/\/+$/, '');
    }
  } catch {
    // URL parsing errors can include the original input.
  }
  throw new Error('CLOAK-ENV host must be an HTTP(S) URL without credentials, a query, or a fragment.');
}

async function pullSecrets(
  host: string,
  token: string,
  environmentId: string | undefined,
  signal: AbortSignal,
): Promise<Secrets> {
  let response: Response;
  try {
    response = await fetch(`${host}/api/sync/pull`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ environmentId }),
      cache: 'no-store',
      redirect: 'manual',
      signal,
    });
  } catch {
    throw new TransientPullError('CLOAK-ENV pull request failed or timed out.');
  }

  if (!response.ok) {
    const message = `CLOAK-ENV pull failed (HTTP ${response.status}).`;
    if (response.status >= 500 && response.status < 600) throw new TransientPullError(message);
    throw new Error(message);
  }

  let body: string;
  try {
    body = await response.text();
  } catch {
    throw new TransientPullError('CLOAK-ENV pull response could not be read or timed out.');
  }

  try {
    const { secrets } = JSON.parse(body);
    if (secrets && typeof secrets === 'object' && !Array.isArray(secrets) &&
        Object.entries(secrets).every(([key, value]) => /^[A-Z0-9_]+$/.test(key) && typeof value === 'string')) {
      return secrets;
    }
  } catch {
    // JSON parsing errors can include secret values.
  }
  throw new Error('CLOAK-ENV pull returned an invalid secrets response.');
}

export async function fetchCloakEnv(options?: FetchCloakEnvOptions): Promise<Secrets> {
  const env = nodeEnv();
  const token = (options?.token ?? env.CLOAK_ENV_TOKEN)?.trim();
  if (!token) throw new Error('CLOAK_ENV_TOKEN is required. Set it or pass a token to the SDK.');
  // Invalid header characters cause fetch to throw before making a network request.
  if (/[^\x21-\x7e]/.test(token)) throw new Error('CLOAK_ENV_TOKEN contains invalid characters.');

  const host = normalizeHost(options?.host ?? env.CLOAK_ENV_HOST ?? DEFAULT_HOST);
  const { environmentId, ttlMs = 300_000, timeoutMs = 5000, staleIfError = true } = options ?? {};
  if (!Number.isFinite(ttlMs) || ttlMs < 0) throw new Error('CLOAK-ENV ttlMs must be a finite non-negative number.');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 2_147_483_647) {
    throw new Error('CLOAK-ENV timeoutMs must be an integer between 0 and 2147483647.');
  }

  const tokenHash = createHash('sha256').update(token).digest('hex');
  const key = JSON.stringify([host, tokenHash, environmentId === undefined ? 'default' : `env:${environmentId}`]);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.fetchedAt < ttlMs) return { ...cached.secrets };

  let request = inflight.get(key);
  if (!request) {
    const refresh = pullSecrets(host, token, environmentId, AbortSignal.timeout(timeoutMs)).then(
      (secrets) => {
        const entry = { secrets, fetchedAt: Date.now() };
        if (inflight.get(key) === refresh) cache.set(key, entry);
        return entry;
      },
      (error: unknown) => {
        if (inflight.get(key) === refresh && !(error instanceof TransientPullError)) cache.delete(key);
        throw error;
      },
    ).finally(() => {
      // A cache clear may have replaced this request with a newer one.
      if (inflight.get(key) === refresh) inflight.delete(key);
    });
    inflight.set(key, refresh);
    request = refresh;
  }

  try {
    return { ...(await request).secrets };
  } catch (error) {
    if (staleIfError && error instanceof TransientPullError && cached && cache.get(key) === cached) {
      return { ...cached.secrets };
    }
    throw error;
  }
}

export async function loadCloakEnv(options?: LoadCloakEnvOptions): Promise<string[]> {
  const env = nodeEnv();
  const secrets = await fetchCloakEnv(options);
  const loadedKeys: string[] = [];
  for (const [key, value] of Object.entries(secrets)) {
    if (!options?.override && env[key] !== undefined) continue;
    env[key] = value;
    loadedKeys.push(key);
  }
  return loadedKeys;
}

export function clearCloakEnvCache(): void {
  cache.clear();
  inflight.clear();
}
