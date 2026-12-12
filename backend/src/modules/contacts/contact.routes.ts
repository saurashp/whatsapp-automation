import { Router } from 'express';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import {
  createContact,
  deleteContact,
  listContacts,
  optInContact,
  updateContact,
} from './contact.controller';

const router = Router();

router.use(authenticateJWT);

router.get('/', listContacts);
router.post('/', requireRole('OWNER'), createContact);
router.patch('/:id', requireRole('OWNER'), updateContact);
router.delete('/:id', requireRole('OWNER'), deleteContact);
router.patch('/:id/opt-in', requireRole('OWNER'), optInContact);

export default router;
