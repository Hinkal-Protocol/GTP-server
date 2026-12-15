import { Router } from 'express';
import { getRequestByShareCode } from '@/controllers/requests';
import { getAnswerPreview, getAnswerShareLink } from '@/controllers/share';
import { rejectWithoutAccess } from '@/middlewares/requireSession';

const router = Router();

router.get('/requests/:requestId/questions/:questionId/share-link', rejectWithoutAccess, getAnswerShareLink);
router.get('/requests/:requestId/questions/:questionId/preview', getAnswerPreview);
router.get('/share/:code', getRequestByShareCode);

export default router;
