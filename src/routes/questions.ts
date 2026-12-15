import { Router } from 'express';
import { findDraftOverlaps, sharpenQuestion, suggestFollowUps, understandChatMessage } from '@/controllers/questions';
import { rejectOverQuestionCap } from '@/middlewares/rateLimit';
import { rejectWithoutAccess } from '@/middlewares/requireSession';
import { rejectWithoutUsage } from '@/middlewares/requireUsage';

const router = Router();

router.post('/questions/sharpen', rejectWithoutAccess, rejectWithoutUsage, rejectOverQuestionCap, sharpenQuestion);
router.post('/questions/follow-ups', rejectWithoutAccess, rejectWithoutUsage, rejectOverQuestionCap, suggestFollowUps);
router.post('/questions/understand', rejectWithoutAccess, rejectWithoutUsage, understandChatMessage);
router.post('/questions/overlaps', rejectWithoutAccess, rejectWithoutUsage, findDraftOverlaps);

export default router;
