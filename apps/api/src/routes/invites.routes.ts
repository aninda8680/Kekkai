import { Router } from 'express';
import {
  previewInviteHandler,
  acceptInviteHandler,
  declineInviteHandler,
  listMyPendingInvitesHandler,
  acceptMyInviteHandler,
  declineMyInviteHandler,
} from '../controllers/invites.controller';
import { requireAuth } from '../middleware/auth';
import { inviteLimiter } from '../middleware/rateLimiter';

const router = Router();

router.use(inviteLimiter);

// Website dashboard: list & respond to own pending invites directly
router.get('/my/pending', requireAuth, listMyPendingInvitesHandler);
router.post('/my/:inviteId/accept', requireAuth, acceptMyInviteHandler);
router.post('/my/:inviteId/decline', requireAuth, declineMyInviteHandler);

// Safe preview: unauthenticated
router.get('/:token', previewInviteHandler);

// Accept: requires authenticated session
router.post('/:token/accept', requireAuth, acceptInviteHandler);

// Decline: optional auth
router.post('/:token/decline', declineInviteHandler);

export default router;
