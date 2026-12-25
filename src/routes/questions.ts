import { Router } from 'express';
import { findDraftOverlaps, sharpenQuestion, suggestFollowUps, understandChatMessage } from '@/controllers/questions';
import { rejectOverQuestionCap } from '@/middlewares/rateLimit';
import { rejectWithoutUsage } from '@/middlewares/requireUsage';

const router = Router();

router.post('/questions/sharpen', rejectWithoutUsage, rejectOverQuestionCap, sharpenQuestion);
router.post('/questions/follow-ups', rejectWithoutUsage, rejectOverQuestionCap, suggestFollowUps);
router.post('/questions/understand', rejectWithoutUsage, understandChatMessage);
router.post('/questions/overlaps', rejectWithoutUsage, findDraftOverlaps);

export default router;
