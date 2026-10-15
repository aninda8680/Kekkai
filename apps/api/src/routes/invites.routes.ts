import { Router } from 'express';
import { previewInviteHandler, acceptInviteHandler, declineInviteHandler } from '../controllers/invites.controller';
import { requireAuth } from '../middleware/auth';
import { inviteLimiter } from '../middleware/rateLimiter';

const router = Router();

router.use(inviteLimiter);

// Safe preview: unauthenticated
router.get('/:token', previewInviteHandler);

// Accept: requires authenticated session
router.post('/:token/accept', requireAuth, acceptInviteHandler);

// Decline: optional auth
router.post('/:token/decline', declineInviteHandler);

export default router;
