import { Router } from 'express';
import { joinWaitlist, listWaitlist, saveWaitlistIntent } from '@/controllers/waitlist';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';

const router = Router();

router.post('/waitlist', joinWaitlist);
router.post('/waitlist/intent', saveWaitlistIntent);
router.get('/admin/waitlist', rejectUnlessAdmin, listWaitlist);

export default router;
