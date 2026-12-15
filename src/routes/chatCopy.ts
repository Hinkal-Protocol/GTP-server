import { Router } from 'express';
import { getChatCopy } from '@/controllers/chatCopy';
import { rejectOverChatCopyCap } from '@/middlewares/rateLimit';
import { rejectWithoutAccess } from '@/middlewares/requireSession';

const router = Router();

router.get('/chat-copy/:language', rejectWithoutAccess, rejectOverChatCopyCap, getChatCopy);

export default router;
