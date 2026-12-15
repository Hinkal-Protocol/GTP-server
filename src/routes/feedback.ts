import { Router } from 'express';
import { listFeedback, rateFeedback } from '@/controllers/feedback';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';
import { rejectWithoutAccess } from '@/middlewares/requireSession';

const router = Router();

router.put('/feedback', rejectWithoutAccess, rateFeedback);
router.get('/admin/feedback', rejectUnlessAdmin, listFeedback);

export default router;
