import { beforeAll, expect, test, vi } from 'vitest';

const projects = new Map<string, any>();
const environments = new Map<string, any>();
const grants = new Set<string>();
vi.mock('../db/prisma', () => ({ default: {
  project: { findFirst: async ({ where, include, select }: any) => {
    const project = projects.get(where.OR[0].id) ?? [...projects.values()].find((p) => p.slug === where.OR[1].slug);
    if (!project) return null;
    const memberFilterUserId = (select?.members ?? include?.members)?.where?.userId;
    return { ...project, members: project.members.filter((m: any) => m.userId === memberFilterUserId) };
  } },
  environment: { findUnique: async ({ where }: any) => environments.get(where.id) ?? null },
  projectMember: { findFirst: async ({ where }: any) => projects.get(where.projectId)?.members.find((m: any) => m.userId === where.userId) ?? null },
  environmentMemberGrant: { findUnique: async ({ where }: any) =>
    grants.has(`${where.memberId_environmentId.memberId}:${where.memberId_environmentId.environmentId}`) ? { canPull: true } : null },
} }));

let canAccess: typeof import('../middleware/rbac.js').canAccessEnvironmentSecrets;
beforeAll(async () => {
  ({ canAccessEnvironmentSecrets: canAccess } = await import('../middleware/rbac.js'));
  projects.set('project-a', { id: 'project-a', slug: 'alpha', ownerId: 'owner-a', members: [
    { id: 'member-dev', userId: 'developer-a', role: 'DEVELOPER' },
    { id: 'member-view', userId: 'viewer-a', role: 'VIEWER' },
  ] });
  projects.set('project-b', { id: 'project-b', slug: 'beta', ownerId: 'owner-b', members: [] });
  environments.set('env-a', { id: 'env-a', projectId: 'project-a', name: 'development', protected: false });
  environments.set('env-prod', { id: 'env-prod', projectId: 'project-a', name: 'production', protected: true });
  environments.set('env-b', { id: 'env-b', projectId: 'project-b', name: 'development', protected: false });
});

test('other tenant and viewer cannot read plaintext or write', async () => {
  expect((await canAccess('developer-a', 'env-b', 'read_values')).allowed).toBe(false);
  expect((await canAccess('viewer-a', 'env-a', 'read_values')).allowed).toBe(false);
  expect((await canAccess('viewer-a', 'env-a', 'write')).allowed).toBe(false);
});

test('protected environment grant is checked on every access and revoked immediately', async () => {
  expect((await canAccess('developer-a', 'env-prod', 'read_values')).allowed).toBe(false);
  grants.add('member-dev:env-prod');
  expect((await canAccess('developer-a', 'env-prod', 'read_values')).allowed).toBe(true);
  grants.delete('member-dev:env-prod');
  expect((await canAccess('developer-a', 'env-prod', 'read_values')).allowed).toBe(false);
  projects.get('project-a').members = [];
  expect((await canAccess('developer-a', 'env-a', 'read_values')).allowed).toBe(false);
});
