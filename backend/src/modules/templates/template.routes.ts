import { Router } from 'express';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import {
  createTemplate,
  deleteTemplate,
  listTemplates,
} from './template.controller';

const router = Router();

router.use(authenticateJWT);

router.get('/', listTemplates);
router.post('/', requireRole('OWNER'), createTemplate);
router.delete('/:id', requireRole('OWNER'), deleteTemplate);

export default router;
