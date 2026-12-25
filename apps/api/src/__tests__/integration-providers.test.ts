import { afterEach, expect, test, vi } from 'vitest';
import { pushToRender, verifyRenderConnection } from '../services/integrations/render';
import { pushToVercel, verifyVercelConnection } from '../services/integrations/vercel';

const token = 'provider-token-canary!';
const value = 'secret-value-canary!';
const secrets = new Map([['APP_KEY', value]]);
const render = { token, externalProjectId: 'srv-example', pruneMissing: false };
const vercel = {
  token, integrationId: 'installation', externalProjectId: 'prj_example', externalTeamId: 'team_example',
  externalTargets: ['preview'], pruneMissing: false,
};
const json = (data: unknown) => new Response(JSON.stringify(data));

afterEach(() => {
  vi.unstubAllGlobals();
});

test('Vercel verifies project access, pins its ID, and upserts encrypted variables for the selected team and targets', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json({ id: 'prj_example' })).mockResolvedValueOnce(json({ failed: [] }));
  vi.stubGlobal('fetch', fetch);

  await expect(verifyVercelConnection(token, 'example-project', 'team_example')).resolves.toBe('prj_example');
  await pushToVercel(vercel, secrets);
  expect(fetch).toHaveBeenCalledTimes(2);
  const [[verifyUrl, verifyInit], [pushUrl, pushInit]] = fetch.mock.calls;
  expect(String(verifyUrl)).toBe('https://api.vercel.com/v9/projects/example-project?teamId=team_example');
  expect(verifyInit.method).toBe('GET');
  expect(verifyInit.headers.Authorization === `Bearer ${token}`).toBe(true);
  expect(String(pushUrl)).toBe('https://api.vercel.com/v10/projects/prj_example/env?teamId=team_example&upsert=true');
  expect(pushInit.method).toBe('POST');
  expect(pushInit.redirect).toBe('error');
  const [variable] = JSON.parse(pushInit.body);
  expect(variable.value === value).toBe(true);
  expect({ ...variable, value: undefined }).toEqual({
    key: 'APP_KEY', value: undefined, type: 'encrypted', target: ['preview'], comment: 'Managed by CLOAK-ENV (installation)',
  });
});

test('Vercel prunes this integration’s absent keys only within its selected scope', async () => {
  const own = { comment: 'Managed by CLOAK-ENV (installation)', target: ['preview'], type: 'encrypted' };
  const fetch = vi.fn().mockResolvedValueOnce(json({ failed: [] })).mockResolvedValueOnce(json([
    { ...own, id: 'remove', key: 'OLD_KEY' },
    { ...own, id: 'current', key: 'APP_KEY' },
    { ...own, id: 'other', key: 'UNRELATED', comment: 'Manual' },
    { ...own, id: 'system', key: 'VERCEL_URL' },
    { ...own, id: 'system-other', key: 'SYSTEM_KEY', system: true },
    { ...own, id: 'branch', key: 'BRANCH_KEY', gitBranch: 'example' },
    { ...own, id: 'shared', key: 'ANOTHER_TARGET', target: ['preview', 'production'] },
    { ...own, id: 'custom', key: 'CUSTOM_KEY', customEnvironmentIds: ['custom'] },
  ])).mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);

  await pushToVercel({ ...vercel, pruneMissing: true }, secrets);
  expect(fetch.mock.calls.map(([url, init]) => [String(url), init.method])).toEqual([
    ['https://api.vercel.com/v10/projects/prj_example/env?teamId=team_example&upsert=true', 'POST'],
    ['https://api.vercel.com/v10/projects/prj_example/env?teamId=team_example', 'GET'],
    ['https://api.vercel.com/v9/projects/prj_example/env/remove?teamId=team_example', 'DELETE'],
  ]);
});

test('Render updates only supplied keys and preserves existing variables by default', async () => {
  const remote = new Map([['UNRELATED', 'existing'], ['OLD_KEY', 'old']]);
  const fetch = vi.fn(async (url: URL, init: RequestInit) => {
    if (init.method === 'PUT') remote.set(url.pathname.split('/').at(-1)!, JSON.parse(String(init.body)).value);
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal('fetch', fetch);
  const managed = new Set(['OLD_KEY']);
  await verifyRenderConnection(token, render.externalProjectId);
  await pushToRender(render, secrets, managed);
  expect(fetch.mock.calls.map(([url, init]) => [String(url), init.method])).toEqual([
    ['https://api.render.com/v1/services/srv-example', 'GET'],
    ['https://api.render.com/v1/services/srv-example/env-vars/APP_KEY', 'PUT'],
  ]);
  expect(remote.get('UNRELATED')).toBe('existing');
  expect(remote.get('OLD_KEY')).toBe('old');
  expect(remote.get('APP_KEY') === value).toBe(true);
  expect([...managed]).toEqual(['OLD_KEY', 'APP_KEY']);
});

test('Render prunes managed absent keys without replacing the service environment', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', fetch);
  const managed = new Set(['OLD_KEY']);
  await pushToRender({ ...render, pruneMissing: true }, secrets, managed);
  expect(fetch.mock.calls.map(([url, init]) => [String(url), init.method])).toEqual([
    ['https://api.render.com/v1/services/srv-example/env-vars/APP_KEY', 'PUT'],
    ['https://api.render.com/v1/services/srv-example/env-vars/OLD_KEY', 'DELETE'],
  ]);
  expect([...managed]).toEqual(['APP_KEY']);
});

test('provider responses and rejected fetches cannot echo credentials or secret values in errors', async () => {
  const echo = `${token} ${value}`;
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(echo, { status: 500 }))
    .mockRejectedValueOnce(new Error(echo))
    .mockResolvedValueOnce(json({ failed: [{ error: { message: echo, value } }] }))
    .mockResolvedValueOnce(new Response(echo, { status: 201 }));
  vi.stubGlobal('fetch', fetch);

  for (const call of [
    () => pushToRender(render, secrets),
    () => verifyRenderConnection(token, render.externalProjectId),
    () => pushToVercel(vercel, secrets),
    () => pushToVercel(vercel, secrets),
  ]) {
    const error = await call().then(() => null, (err: Error) => err);
    expect(error).toBeInstanceOf(Error);
    expect(error!.message.includes(token) || error!.message.includes(value)).toBe(false);
    expect(error!.cause).toBeUndefined();
  }
});
