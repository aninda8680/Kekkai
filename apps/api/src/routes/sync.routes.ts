import { Router } from 'express';
import { syncPush, syncPull } from '../controllers/sync.controller';
import { type AuthRequest, requireAuth, requireCliToken, requireServiceTokenScope } from '../middleware/auth';
import { serviceTokenLimiter, syncLimiter } from '../middleware/rateLimiter';

const router = Router();

router.use(requireAuth, (req: AuthRequest, res, next) => {
  const limiter = req.user?.tokenType === 'service' ? serviceTokenLimiter : syncLimiter;
  return limiter(req, res, next);
});

router.post('/push', requireCliToken, syncPush);
router.post('/pull', requireServiceTokenScope, syncPull);

export default router;
