import { Router } from 'express';
import { getChatCopy } from '@/controllers/chatCopy';
import { rejectOverChatCopyCap } from '@/middlewares/rateLimit';

const router = Router();

router.get('/chat-copy/:language', rejectOverChatCopyCap, getChatCopy);

export default router;
