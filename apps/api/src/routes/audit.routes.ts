import { Router } from 'express';
import { getAuditLogs, deleteAuditLogs } from '../controllers/audit.controller';
import { requireAuth } from '../middleware/auth';
import { generalLimiter } from '../middleware/rateLimiter';

const router = Router();

router.use(requireAuth, generalLimiter);
router.get('/', getAuditLogs);
router.delete('/', deleteAuditLogs);

export default router;
