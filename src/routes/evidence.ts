import { Router } from 'express';
import { gmailQueries, pickGmailMessages, pickGranolaMeetings, slackQueries } from '@/controllers/evidence';
import { rejectWithoutAccess } from '@/middlewares/requireSession';
import { keepCheckPayer } from '@/middlewares/requireUsage';

const router = Router();

router.post(
  '/requests/:requestId/questions/:questionId/evidence/gmail/queries',
  rejectWithoutAccess,
  keepCheckPayer,
  gmailQueries,
);
router.post(
  '/requests/:requestId/questions/:questionId/evidence/gmail/picks',
  rejectWithoutAccess,
  keepCheckPayer,
  pickGmailMessages,
);
router.post(
  '/requests/:requestId/questions/:questionId/evidence/slack/queries',
  rejectWithoutAccess,
  keepCheckPayer,
  slackQueries,
);
router.post(
  '/requests/:requestId/questions/:questionId/evidence/granola/picks',
  rejectWithoutAccess,
  keepCheckPayer,
  pickGranolaMeetings,
);

export default router;
