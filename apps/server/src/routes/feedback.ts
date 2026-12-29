import { Router } from 'express';
import { listFeedback, rateFeedback } from '@/controllers/feedback';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';

const router = Router();

router.put('/feedback', rateFeedback);
router.get('/admin/feedback', rejectUnlessAdmin, listFeedback);

export default router;
