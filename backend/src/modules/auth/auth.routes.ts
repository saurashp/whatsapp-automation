import { Router } from 'express';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { getMe, login } from './auth.controller';

const router = Router();

router.post('/login', login);
router.get('/me', authenticateJWT, getMe);

export default router;
