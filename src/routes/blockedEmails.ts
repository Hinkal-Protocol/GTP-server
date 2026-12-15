import { Router } from 'express';
import { listBlockedEmails, setBlockedEmail } from '@/controllers/blockedEmails';
import { rejectWithoutAccess } from '@/middlewares/requireSession';

const router = Router();

router.get('/blocked-emails', rejectWithoutAccess, listBlockedEmails);
router.put('/blocked-emails', rejectWithoutAccess, setBlockedEmail);

export default router;
