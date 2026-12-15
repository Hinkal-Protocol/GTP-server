import { Router } from 'express';
import { gmailQueries, pickGmailMessages, pickGranolaMeetings, slackQueries } from '@/controllers/evidence';
import { rejectWithoutAccess } from '@/middlewares/requireSession';

const router = Router();

router.post('/requests/:requestId/questions/:questionId/evidence/gmail/queries', rejectWithoutAccess, gmailQueries);
router.post('/requests/:requestId/questions/:questionId/evidence/gmail/picks', rejectWithoutAccess, pickGmailMessages);
router.post('/requests/:requestId/questions/:questionId/evidence/slack/queries', rejectWithoutAccess, slackQueries);
router.post(
  '/requests/:requestId/questions/:questionId/evidence/granola/picks',
  rejectWithoutAccess,
  pickGranolaMeetings,
);

export default router;
