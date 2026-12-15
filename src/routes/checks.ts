import { Router } from 'express';
import { abortCheck, beginCheck, keepCheckAlive, noteExclusions, sealProofs, startCheck } from '@/controllers/checks';
import { rejectOverQuestionCap } from '@/middlewares/rateLimit';
import { rejectWithoutAccess } from '@/middlewares/requireSession';
import { rejectCheckWithoutUsage } from '@/middlewares/requireUsage';

const router = Router();

router.post(
  '/requests/:requestId/questions/:questionId/check/begin',
  rejectWithoutAccess,
  rejectCheckWithoutUsage,
  beginCheck,
);
router.post(
  '/requests/:requestId/check/exclusions-note',
  rejectWithoutAccess,
  rejectOverQuestionCap,
  rejectCheckWithoutUsage,
  noteExclusions,
);
router.post('/requests/:requestId/questions/:questionId/check/abort', rejectWithoutAccess, abortCheck);
router.post('/requests/:requestId/questions/:questionId/check/alive', rejectWithoutAccess, keepCheckAlive);
router.post('/requests/:requestId/questions/:questionId/proofs', rejectWithoutAccess, sealProofs);
router.post('/requests/:requestId/questions/:questionId/check', rejectWithoutAccess, startCheck);

export default router;
