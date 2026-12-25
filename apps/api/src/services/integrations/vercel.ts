import { z } from 'zod';
import {
  discardResponse, providerRequest, ProviderSyncError, PROVIDER_TIMEOUT_MS, readProviderJson,
} from './providerHttp';

interface VercelConfig {
  integrationId: string;
  token: string;
  externalProjectId: string;
  externalTeamId?: string | null;
  externalTargets: string[];
  pruneMissing: boolean;
}

const ProviderId = z.string().regex(/^[A-Za-z0-9_-]+$/).max(256);
const ExistingEnv = z.object({
  id: ProviderId,
  key: z.string(),
  type: z.string().optional(),
  system: z.boolean().optional(),
  comment: z.string().nullish(),
  target: z.array(z.string()).nullish(),
  customEnvironmentIds: z.array(z.string()).nullish(),
  gitBranch: z.string().nullish(),
});
const EnvList = z.union([z.array(ExistingEnv), z.object({ envs: z.array(ExistingEnv) })]);
const UpsertResult = z.object({ failed: z.array(z.unknown()) });

function projectUrl(version: number, projectId: string, teamId?: string | null, suffix = ''): URL {
  const url = new URL(`https://api.vercel.com/v${version}/projects/${encodeURIComponent(projectId)}${suffix}`);
  if (teamId) url.searchParams.set('teamId', teamId);
  return url;
}

export async function verifyVercelConnection(token: string, projectId: string, teamId?: string): Promise<string> {
  const response = await providerRequest(projectUrl(9, projectId, teamId), token, AbortSignal.timeout(PROVIDER_TIMEOUT_MS));
  const project = z.object({ id: ProviderId }).safeParse(await readProviderJson(response));
  if (!project.success) throw new ProviderSyncError('Provider returned an invalid project.');
  return project.data.id;
}

export async function pushToVercel(
  config: VercelConfig,
  secrets: ReadonlyMap<string, string>,
  signal = AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
): Promise<void> {
  const { integrationId, externalProjectId, externalTeamId, externalTargets, token } = config;
  const url = projectUrl(10, externalProjectId, externalTeamId, '/env');
  const comment = `Managed by CLOAK-ENV (${integrationId})`;
  if (secrets.size) {
    const upsertUrl = new URL(url);
    upsertUrl.searchParams.set('upsert', 'true');
    const variables = Array.from(secrets, ([key, value]) => ({
      key, value, type: 'encrypted', target: externalTargets, comment,
    }));
    const response = await providerRequest(upsertUrl, token, signal, 'POST', variables);
    const result = UpsertResult.safeParse(await readProviderJson(response));
    if (!result.success || result.data.failed.length) {
      throw new ProviderSyncError('Vercel did not confirm all environment variable updates.');
    }
  }

  if (!config.pruneMissing) return;
  const response = await providerRequest(url, token, signal);
  const list = EnvList.safeParse(await readProviderJson(response));
  if (!list.success) throw new ProviderSyncError('Vercel returned an invalid environment variable list.');
  const variables = Array.isArray(list.data) ? list.data : list.data.envs;
  for (const item of variables) {
    if (item.comment !== comment || secrets.has(item.key) || item.key.startsWith('VERCEL_') ||
        item.system || item.type === 'system' || item.gitBranch || item.customEnvironmentIds?.length ||
        !item.target?.length || !item.target.every((target) => externalTargets.includes(target))) continue;
    const deleteUrl = projectUrl(9, externalProjectId, externalTeamId, `/env/${encodeURIComponent(item.id)}`);
    discardResponse(await providerRequest(deleteUrl, token, signal, 'DELETE'));
  }
}
