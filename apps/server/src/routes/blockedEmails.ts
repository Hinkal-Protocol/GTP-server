import { Router } from 'express';
import { listBlockedEmails, setBlockedEmail } from '@/controllers/blockedEmails';

const router = Router();

router.get('/blocked-emails', listBlockedEmails);
router.put('/blocked-emails', setBlockedEmail);

export default router;
