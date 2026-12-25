import { Router } from 'express';
import {
  abortCheck,
  askForUsage,
  beginCheck,
  getCheckPayer,
  keepCheckAlive,
  logCheckEvents,
  noteExclusions,
  sealProofs,
  startCheck,
} from '@/controllers/checks';
import { rejectOverQuestionCap } from '@/middlewares/rateLimit';
import { keepCheckPayer, rejectCheckWithoutUsage, takeCheckPayerChoice } from '@/middlewares/requireUsage';
import { accountFromQuery } from '@/middlewares/accountFromQuery';

const router = Router();

router.get('/requests/:requestId/check/payer', getCheckPayer);
router.post('/requests/:requestId/check/ask-usage', askForUsage);
router.post(
  '/requests/:requestId/questions/:questionId/check/begin',
  takeCheckPayerChoice,
  rejectCheckWithoutUsage,
  beginCheck,
);
router.post(
  '/requests/:requestId/check/exclusions-note',
  rejectOverQuestionCap,
  takeCheckPayerChoice,
  rejectCheckWithoutUsage,
  noteExclusions,
);
router.post('/requests/:requestId/check/logs', logCheckEvents);
router.post('/requests/:requestId/questions/:questionId/check/abort', accountFromQuery, abortCheck);
router.post('/requests/:requestId/questions/:questionId/check/alive', keepCheckAlive);
router.post('/requests/:requestId/questions/:questionId/proofs', keepCheckPayer, sealProofs);
router.post('/requests/:requestId/questions/:questionId/check', keepCheckPayer, startCheck);

export default router;
