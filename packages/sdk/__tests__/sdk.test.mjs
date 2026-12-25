import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, test } from 'node:test';
import { clearCloakEnvCache, fetchCloakEnv, loadCloakEnv } from '@cloak-env/sdk';
import { registerCloakEnv } from '@cloak-env/sdk/next';

const TOKEN = 'cloak-env_svc_sdk_test';
const ENV_KEY = 'SDK_TEST_SECRET';
const SECRET_VALUE = 'synthetic-secret';
const originalFetch = globalThis.fetch;
const originalNow = Date.now;
const originalEnv = Object.fromEntries(
  ['CLOAK_ENV_TOKEN', 'CLOAK_ENV_HOST', 'NEXT_RUNTIME', ENV_KEY, 'SDK_TEST_ADDED']
    .map((key) => [key, process.env[key]]),
);

beforeEach(() => {
  for (const key of Object.keys(originalEnv)) delete process.env[key];
  process.env.CLOAK_ENV_TOKEN = TOKEN;
  clearCloakEnvCache();
});

afterEach(() => {
  clearCloakEnvCache();
  Date.now = originalNow;
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function pullResponse(value = SECRET_VALUE) {
  return new Response(JSON.stringify({ secrets: { [ENV_KEY]: value }, revision: '1.1' }));
}

test('caches a copy within the TTL and refreshes when it expires', async () => {
  let now = 1000;
  Date.now = () => now;
  let requests = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://cloak-env.onrender.com/api/sync/pull');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization === `Bearer ${TOKEN}`, true);
    assert.equal(init.body, '{}');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.redirect, 'manual');
    assert.ok(init.signal instanceof AbortSignal);
    return pullResponse(`value-${++requests}`);
  };

  const options = { ttlMs: 100 };
  const first = await fetchCloakEnv(options);
  assert.equal(first[ENV_KEY] === 'value-1', true);
  first[ENV_KEY] = 'changed-by-caller';
  now = 1099;
  assert.equal((await fetchCloakEnv(options))[ENV_KEY] === 'value-1', true);
  assert.equal(requests, 1);
  now = 1100;
  assert.equal((await fetchCloakEnv(options))[ENV_KEY] === 'value-2', true);
  assert.equal(requests, 2);
});

test('isolates cache entries by normalized host, token, and environment', async () => {
  const requests = [];
  process.env.CLOAK_ENV_HOST = 'https://vault.example.test///';
  globalThis.fetch = async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });
    return pullResponse();
  };
  await fetchCloakEnv();
  await fetchCloakEnv({ host: 'https://vault.example.test' });
  await fetchCloakEnv({ host: 'https://other.example.test/' });
  await fetchCloakEnv({ token: 'another-synthetic-token' });
  await fetchCloakEnv({ environmentId: 'a206c9d5-a4e1-4e8a-947e-ba25f30504d0' });

  assert.deepEqual(requests, [
    { url: 'https://vault.example.test/api/sync/pull', body: {} },
    { url: 'https://other.example.test/api/sync/pull', body: {} },
    { url: 'https://vault.example.test/api/sync/pull', body: {} },
    { url: 'https://vault.example.test/api/sync/pull', body: { environmentId: 'a206c9d5-a4e1-4e8a-947e-ba25f30504d0' } },
  ]);
});

test('deduplicates concurrent cold pulls', async () => {
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return pullResponse();
  };
  const results = await Promise.all([fetchCloakEnv(), fetchCloakEnv(), fetchCloakEnv()]);
  assert.equal(requests, 1);
  assert.ok(results.every((secrets) => secrets[ENV_KEY] === SECRET_VALUE));
  assert.notStrictEqual(results[0], results[1]);
});

test('coalesces a failed refresh while honoring staleIfError for each caller', async () => {
  globalThis.fetch = async () => pullResponse();
  await fetchCloakEnv();
  let refreshes = 0;
  globalThis.fetch = async () => {
    refreshes++;
    return new Response(SECRET_VALUE, { status: 500 });
  };
  const [stale] = await Promise.all([
    fetchCloakEnv({ ttlMs: 0, staleIfError: true }),
    assert.rejects(fetchCloakEnv({ ttlMs: 0, staleIfError: false }), /HTTP 500/),
  ]);
  assert.equal(stale[ENV_KEY] === SECRET_VALUE, true);
  assert.equal(refreshes, 1);
});

test('uses stale secrets on network failure and rejects cold failures', async () => {
  globalThis.fetch = async () => pullResponse();
  await fetchCloakEnv();
  globalThis.fetch = async () => { throw new Error(`${TOKEN} ${SECRET_VALUE}`); };
  assert.equal((await fetchCloakEnv({ ttlMs: 0 }))[ENV_KEY] === SECRET_VALUE, true);

  clearCloakEnvCache();
  await assert.rejects(fetchCloakEnv(), (error) => {
    assert.equal(error.message, 'CLOAK-ENV pull request failed or timed out.');
    assert.equal(error.cause, undefined);
    return true;
  });
  globalThis.fetch = async () => new Response(SECRET_VALUE, { status: 500 });
  await assert.rejects(fetchCloakEnv(), (error) => {
    assert.equal(error.message, 'CLOAK-ENV pull failed (HTTP 500).');
    assert.equal(error.cause, undefined);
    return true;
  });
});

test('rejects denied, redirected, and invalid responses without exposing their contents', async () => {
  for (const status of [401, 403, 302]) {
    globalThis.fetch = async () => pullResponse();
    await fetchCloakEnv({ ttlMs: 0 });
    globalThis.fetch = async () => new Response(`${TOKEN} ${SECRET_VALUE}`, { status });
    await assert.rejects(fetchCloakEnv({ ttlMs: 0 }), (error) => {
      assert.equal(error.message === `CLOAK-ENV pull failed (HTTP ${status}).`, true);
      return true;
    });
    globalThis.fetch = async () => new Response(null, { status: 503 });
    await assert.rejects(fetchCloakEnv(), /HTTP 503/);
  }

  globalThis.fetch = async () => new Response(`{"secrets":{"${ENV_KEY}":"${SECRET_VALUE}`, { status: 200 });
  await assert.rejects(fetchCloakEnv(), (error) => {
    assert.equal(error.message === 'CLOAK-ENV pull returned an invalid secrets response.', true);
    assert.equal(error.cause, undefined);
    return true;
  });
});

test('clearing the cache detaches pending pulls from newer entries', async () => {
  let finishOldPull;
  globalThis.fetch = () => new Promise((resolve) => { finishOldPull = resolve; });
  const oldPull = fetchCloakEnv();
  clearCloakEnvCache();

  globalThis.fetch = async () => pullResponse('new-value');
  assert.equal((await fetchCloakEnv())[ENV_KEY] === 'new-value', true);
  finishOldPull(pullResponse('old-value'));
  assert.equal((await oldPull)[ENV_KEY] === 'old-value', true);
  assert.equal((await fetchCloakEnv())[ENV_KEY] === 'new-value', true);
});

test('loadCloakEnv preserves even empty platform values unless override is true', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    secrets: { [ENV_KEY]: SECRET_VALUE, SDK_TEST_ADDED: 'added-value' },
  }));
  process.env[ENV_KEY] = '';

  assert.deepEqual(await loadCloakEnv(), ['SDK_TEST_ADDED']);
  assert.equal(process.env[ENV_KEY], '');
  assert.equal(process.env.SDK_TEST_ADDED === 'added-value', true);
  assert.deepEqual(await loadCloakEnv({ override: true }), [ENV_KEY, 'SDK_TEST_ADDED']);
  assert.equal(process.env[ENV_KEY] === SECRET_VALUE, true);
});

test('reports a missing token without making a request', async () => {
  let requests = 0;
  globalThis.fetch = async () => { requests++; return pullResponse(); };
  delete process.env.CLOAK_ENV_TOKEN;
  await assert.rejects(fetchCloakEnv(), /CLOAK_ENV_TOKEN is required/);
  assert.equal(requests, 0);
});

test('Next.js registration skips Edge and missing optional tokens', async () => {
  let requests = 0;
  globalThis.fetch = async () => { requests++; return pullResponse(); };
  process.env.NEXT_RUNTIME = 'edge';
  await registerCloakEnv({ required: true });
  await assert.rejects(loadCloakEnv(), /requires the Node\.js runtime/);
  assert.equal(requests, 0);
  assert.equal(process.env[ENV_KEY], undefined);

  process.env.NEXT_RUNTIME = 'nodejs';
  delete process.env.CLOAK_ENV_TOKEN;
  await registerCloakEnv();
  await assert.rejects(registerCloakEnv({ required: true }), /CLOAK_ENV_TOKEN is required/);
  assert.equal(requests, 0);
  await registerCloakEnv({ token: TOKEN });
  assert.equal(requests, 1);
  assert.equal(process.env[ENV_KEY] === SECRET_VALUE, true);
});

test('browser and Edge package conditions resolve without Node globals', () => {
  const script = `
    delete globalThis.process;
    const { registerCloakEnv } = await import('@cloak-env/sdk/next');
    const { loadCloakEnv } = await import('@cloak-env/sdk');
    await registerCloakEnv({ required: true });
    const message = await loadCloakEnv().catch(error => error.message);
    if (message !== 'CLOAK-ENV SDK requires the Node.js runtime.') throw new Error('Unexpected runtime entry');
  `;
  for (const condition of ['edge-light', 'browser']) {
    execFileSync(process.execPath, [`--conditions=${condition}`, '--input-type=module', '-e', script]);
  }
});
