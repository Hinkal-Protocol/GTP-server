import { Router } from 'express';
import { gmailQueries, pickGmailMessages, pickGranolaMeetings, slackQueries } from '@/controllers/evidence';
import { keepCheckPayer } from '@/middlewares/requireUsage';

const router = Router();

router.post('/requests/:requestId/questions/:questionId/evidence/gmail/queries', keepCheckPayer, gmailQueries);
router.post('/requests/:requestId/questions/:questionId/evidence/gmail/picks', keepCheckPayer, pickGmailMessages);
router.post('/requests/:requestId/questions/:questionId/evidence/slack/queries', keepCheckPayer, slackQueries);
router.post('/requests/:requestId/questions/:questionId/evidence/granola/picks', keepCheckPayer, pickGranolaMeetings);

export default router;
