import { Router } from 'express';
import { handleIncomingWebhook, verifyMetaWebhook } from './webhook.controller';

const router = Router();

router.get('/whatsapp', verifyMetaWebhook);
router.post('/whatsapp', handleIncomingWebhook);

export default router;
