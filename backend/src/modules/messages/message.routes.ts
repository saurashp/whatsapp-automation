import { Router } from 'express';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { cancelMessage, listMessages, sendMessage } from './message.controller';

const router = Router();

router.use(authenticateJWT);

router.get('/', listMessages);
router.post('/send', sendMessage);
router.patch('/:id/cancel', cancelMessage);

export default router;
