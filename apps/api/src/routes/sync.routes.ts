import { Router } from 'express';
import { syncPush, syncPull } from '../controllers/sync.controller';
import { requireAuth, requireCliToken, requireServiceTokenScope } from '../middleware/auth';
import { syncLimiter } from '../middleware/rateLimiter';

const router = Router();

router.use(requireAuth, syncLimiter);

router.post('/push', requireCliToken, syncPush);
router.post('/pull', requireServiceTokenScope, syncPull);

export default router;
