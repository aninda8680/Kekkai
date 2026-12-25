import { Router } from 'express';
import {
  getProjects,
  createProject,
  getProject,
  checkProjectAccess,
  updateProject,
  deleteProject,
} from '../controllers/projects.controller';
import {
  createInviteHandler,
  listInvitesHandler,
  resendInviteHandler,
  revokeInviteHandler,
  listMembersHandler,
  updateMemberRoleHandler,
  removeMemberHandler,
} from '../controllers/invites.controller';
import {
  listEnvironments,
  createEnvironment,
  cloneEnvironment,
  updateEnvironment,
  deleteEnvironment,
} from '../controllers/environments.controller';
import { listSecrets, upsertSecret, deleteSecret, revealSecret, getSecretHistory, rollbackSecret, restoreSecret } from '../controllers/secrets.controller';
import { requireAuth, requireCliToken } from '../middleware/auth';
import { revealLimiter, generalLimiter } from '../middleware/rateLimiter';
import {
  createIntegration, deleteIntegration, listIntegrations, syncIntegration, updateIntegration,
} from '../controllers/integrations.controller';

const router = Router();

router.use(requireAuth);
router.use(generalLimiter);

// ── Projects ──
router.get('/', getProjects);
router.post('/', createProject);
router.get('/:projectId/check-access', checkProjectAccess);
router.get('/:projectId', getProject);
router.patch('/:projectId', updateProject);
router.delete('/:projectId', deleteProject);

router.get('/:projectId/integrations', listIntegrations);
router.post('/:projectId/integrations', createIntegration);
router.post('/:projectId/integrations/:integrationId/sync', syncIntegration);
router.patch('/:projectId/integrations/:integrationId', updateIntegration);
router.delete('/:projectId/integrations/:integrationId', deleteIntegration);

// ── Invites ──
router.post('/:projectId/invites', createInviteHandler);
router.get('/:projectId/invites', listInvitesHandler);
router.post('/:projectId/invites/:inviteId/resend', resendInviteHandler);
router.delete('/:projectId/invites/:inviteId', revokeInviteHandler);

// ── Members ──
router.get('/:projectId/members', listMembersHandler);
router.patch('/:projectId/members/:userId', updateMemberRoleHandler);
router.delete('/:projectId/members/:userId', removeMemberHandler);
// Legacy compatibility
router.post('/:projectId/members', createInviteHandler);

// ── Environments ──
router.get('/:projectId/environments', listEnvironments);
router.post('/:projectId/environments', createEnvironment);
router.patch('/:projectId/environments/:envId', updateEnvironment);
router.delete('/:projectId/environments/:envId', deleteEnvironment);
router.post('/:projectId/environments/:envId/clone', cloneEnvironment);

// ── Secrets (metadata) — web + CLI ──
router.get('/:projectId/environments/:envId/secrets', listSecrets);
router.post('/:projectId/environments/:envId/secrets', upsertSecret);
router.delete('/:projectId/environments/:envId/secrets/:id', deleteSecret);
router.get('/:projectId/environments/:envId/secrets/:id/history', getSecretHistory);
router.post('/:projectId/environments/:envId/secrets/:id/rollback', rollbackSecret);
router.post('/:projectId/environments/:envId/secrets/:key/restore', restoreSecret);

// ── Secret reveal — CLI ONLY ──
router.get(
  '/:projectId/environments/:envId/secrets/:id/reveal',
  requireCliToken,   // ← Checked BEFORE any business logic
  revealLimiter,
  revealSecret
);

export default router;
