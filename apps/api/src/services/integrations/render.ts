import { discardResponse, providerRequest, PROVIDER_TIMEOUT_MS } from './providerHttp';

interface RenderConfig {
  token: string;
  externalProjectId: string;
  pruneMissing: boolean;
}

function serviceUrl(serviceId: string, suffix = ''): URL {
  return new URL(`https://api.render.com/v1/services/${encodeURIComponent(serviceId)}${suffix}`);
}

export async function verifyRenderConnection(token: string, serviceId: string): Promise<void> {
  discardResponse(await providerRequest(serviceUrl(serviceId), token, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)));
}

export async function pushToRender(
  config: RenderConfig,
  secrets: ReadonlyMap<string, string>,
  managedKeys = new Set<string>(),
  signal = AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
): Promise<void> {
  const { token, externalProjectId } = config;
  const variableUrl = (key: string) => serviceUrl(externalProjectId, `/env-vars/${encodeURIComponent(key)}`);
  const entries = Array.from(secrets);
  for (let offset = 0; offset < entries.length; offset += 4) {
    // Wait for every update in the batch so acknowledged keys are tracked even on partial failure.
    const results = await Promise.allSettled(entries.slice(offset, offset + 4).map(async ([key, value]) => {
      discardResponse(await providerRequest(variableUrl(key), token, signal, 'PUT', { value }));
      managedKeys.add(key);
    }));
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
  }

  if (!config.pruneMissing) return;
  for (const key of managedKeys) {
    if (secrets.has(key)) continue;
    discardResponse(await providerRequest(variableUrl(key), token, signal, 'DELETE'));
    managedKeys.delete(key);
  }
}
