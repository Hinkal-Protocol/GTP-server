import { Router } from 'express';
import {
  abortCheck,
  askForUsage,
  beginCheck,
  getCheckPayer,
  keepCheckAlive,
  noteExclusions,
  sealProofs,
  startCheck,
} from '@/controllers/checks';
import { rejectOverQuestionCap } from '@/middlewares/rateLimit';
import { rejectWithoutAccess } from '@/middlewares/requireSession';
import { keepCheckPayer, rejectCheckWithoutUsage, takeCheckPayerChoice } from '@/middlewares/requireUsage';
import { accountFromQuery } from '@/middlewares/accountFromQuery';

const router = Router();

router.get('/requests/:requestId/check/payer', rejectWithoutAccess, getCheckPayer);
router.post('/requests/:requestId/check/ask-usage', rejectWithoutAccess, askForUsage);
router.post(
  '/requests/:requestId/questions/:questionId/check/begin',
  rejectWithoutAccess,
  takeCheckPayerChoice,
  rejectCheckWithoutUsage,
  beginCheck,
);
router.post(
  '/requests/:requestId/check/exclusions-note',
  rejectWithoutAccess,
  rejectOverQuestionCap,
  takeCheckPayerChoice,
  rejectCheckWithoutUsage,
  noteExclusions,
);
router.post(
  '/requests/:requestId/questions/:questionId/check/abort',
  accountFromQuery,
  rejectWithoutAccess,
  abortCheck,
);
router.post('/requests/:requestId/questions/:questionId/check/alive', rejectWithoutAccess, keepCheckAlive);
router.post('/requests/:requestId/questions/:questionId/proofs', rejectWithoutAccess, keepCheckPayer, sealProofs);
router.post('/requests/:requestId/questions/:questionId/check', rejectWithoutAccess, keepCheckPayer, startCheck);

export default router;
