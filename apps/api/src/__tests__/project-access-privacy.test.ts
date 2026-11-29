import { expect, test, vi } from 'vitest';

const project = { id: 'project-a', slug: 'private-project', name: 'Private Project' };
vi.mock('../db/prisma', () => ({ default: {
  user: { findUnique: async () => ({ id: 'outsider', email: 'outsider@test.invalid' }) },
  project: { findFirst: async ({ where }: any) =>
    [project.id, project.slug].includes(where.OR[0].id) ? project : null },
  invite: { findFirst: async () => null },
} }));
vi.mock('../middleware/rbac', () => ({ getProjectMembership: async () => ({ isMember: false, role: null }) }));
vi.mock('../middleware/audit', () => ({ writeAuditLog: () => undefined }));

test('non-member sees same generic response for existing and unknown project', async () => {
  const { checkProjectAccess } = await import('../controllers/projects.controller.js');
  const invoke = async (projectId: string) => {
    let body: any;
    const req = { user: { id: 'outsider' }, params: { projectId } } as any;
    const res = { json: (value: any) => { body = value; return res; } } as any;
    await checkProjectAccess(req, res);
    return body;
  };
  expect(await invoke('private-project')).toEqual({ isMember: false, hasPendingInvite: false });
  expect(await invoke('unknown-project')).toEqual(await invoke('private-project'));
});
