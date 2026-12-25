import { Router } from 'express';
import {
  addQuestion,
  cancelQuestion,
  checkDeliverability,
  createRequest,
  createRequests,
  decideQuestions,
  getReceivedPosition,
  getRequestFile,
  getRequestForSubject,
  getRequestProgress,
  getRequestsActivity,
  getRequestsAttention,
  getSentPosition,
  getWaitingChat,
  hideReceivedChat,
  hideSentChat,
  listPendingRequests,
  listReceivedRequests,
  listSentRequests,
  markReceivedSeen,
  markRequestSeen,
  renameReceivedChat,
  renameSentChat,
  reopenDecisions,
  setQuestionVisibility,
} from '@/controllers/requests';
import { setAnswerComment } from '@/controllers/answerComments';
import { askToShareAnswer, decideAnswerShare, removeAnswerShare } from '@/controllers/answerShares';
import { rejectWithoutUsage } from '@/middlewares/requireUsage';

const router = Router();

router.post('/requests', rejectWithoutUsage, createRequest);
router.post('/requests/many', rejectWithoutUsage, createRequests);
router.get('/requests/activity', getRequestsActivity);
router.get('/requests/attention', getRequestsAttention);
router.get('/requests/sent', listSentRequests);
router.get('/requests/sent/:requestId/position', getSentPosition);
router.get('/requests/received', listReceivedRequests);
router.get('/requests/received/pending', listPendingRequests);
router.get('/requests/received/:requestId/position', getReceivedPosition);
router.post('/requests/waiting', getWaitingChat);
router.post('/emails/deliverability', checkDeliverability);
router.get('/requests/:requestId', getRequestForSubject);
router.get('/requests/:requestId/progress', getRequestProgress);
router.get('/requests/:requestId/files/:fileId', getRequestFile);
router.post('/requests/:requestId/seen', markRequestSeen);
router.post('/requests/received/:requestId/seen', markReceivedSeen);
router.post('/requests/:requestId/hide', hideSentChat);
router.post('/requests/received/:requestId/hide', hideReceivedChat);
router.post('/requests/:requestId/title', renameSentChat);
router.post('/requests/received/:requestId/title', renameReceivedChat);
router.post('/requests/:requestId/decisions', decideQuestions);
router.post('/requests/received/:requestId/reopen', reopenDecisions);
router.post('/requests/:requestId/questions', rejectWithoutUsage, addQuestion);
router.post('/requests/:requestId/questions/:questionId/cancel', cancelQuestion);
router.post('/requests/:requestId/questions/:questionId/visibility', setQuestionVisibility);
router.post('/requests/:requestId/questions/:questionId/comment', setAnswerComment);
router.post('/requests/:requestId/questions/:questionId/shares', askToShareAnswer);
router.post('/requests/:requestId/questions/:questionId/shares/decision', decideAnswerShare);
router.post('/requests/:requestId/questions/:questionId/shares/remove', removeAnswerShare);

export default router;
