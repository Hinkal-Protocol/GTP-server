import { Router } from 'express';
import { getRequestByShareCode } from '@/controllers/requests';
import { getAnswerPreview, getAnswerShareLink, getAnswerSharePost } from '@/controllers/share';

const router = Router();

router.get('/requests/:requestId/questions/:questionId/share-link', getAnswerShareLink);
router.get('/requests/:requestId/questions/:questionId/share-post', getAnswerSharePost);
router.get('/requests/:requestId/questions/:questionId/preview', getAnswerPreview);
router.get('/share/:code', getRequestByShareCode);

export default router;
