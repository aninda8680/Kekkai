import { Router } from 'express';
import { requireAuth, requireSuperadmin } from '../middleware/auth';
import {
  getAdminStats,
  getAdminUsers,
  updateUserRole,
  toggleUserLock,
  deleteAdminUser,
  getAdminProjects,
  getAdminAuditLogs,
  getAdminSystemInfo,
} from '../controllers/admin.controller';

const router = Router();

// All routes here strictly require superadmin authentication
router.use(requireAuth, requireSuperadmin);

router.get('/stats', getAdminStats);
router.get('/users', getAdminUsers);
router.patch('/users/:userId/role', updateUserRole);
router.patch('/users/:userId/lock', toggleUserLock);
router.delete('/users/:userId', deleteAdminUser);
router.get('/projects', getAdminProjects);
router.get('/audit', getAdminAuditLogs);
router.get('/system', getAdminSystemInfo);

export default router;
