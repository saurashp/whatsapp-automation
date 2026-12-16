import { Router } from 'express';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import {
  createUser,
  deleteUser,
  listUsers,
  updateUserRole,
} from './user.controller';

const router = Router();

router.use(authenticateJWT, requireRole('OWNER'));

router.get('/', listUsers);
router.post('/', createUser);
router.patch('/:id/role', updateUserRole);
router.delete('/:id', deleteUser);

export default router;
