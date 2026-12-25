export const PROVIDER_TIMEOUT_MS = 20_000;

export class ProviderSyncError extends Error {}

export async function providerRequest(
  url: URL,
  token: string,
  signal: AbortSignal,
  method = 'GET',
  body?: unknown,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      redirect: 'error',
      cache: 'no-store',
    });
  } catch {
    throw new ProviderSyncError('Provider request failed or timed out.');
  }
  if (response.ok || (method === 'DELETE' && response.status === 404)) return response;
  discardResponse(response);
  throw new ProviderSyncError(`Provider returned HTTP ${response.status}.`);
}

export function discardResponse(response: Response): void {
  void response.body?.cancel().catch(() => {});
}

export async function readProviderJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ProviderSyncError('Provider returned an invalid response.');
  }
}
