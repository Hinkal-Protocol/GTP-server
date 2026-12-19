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
import { rejectWithoutAccess } from '@/middlewares/requireSession';
import { rejectWithoutUsage } from '@/middlewares/requireUsage';

const router = Router();

router.post('/requests', rejectWithoutAccess, rejectWithoutUsage, createRequest);
router.post('/requests/many', rejectWithoutAccess, rejectWithoutUsage, createRequests);
router.get('/requests/activity', rejectWithoutAccess, getRequestsActivity);
router.get('/requests/attention', rejectWithoutAccess, getRequestsAttention);
router.get('/requests/sent', rejectWithoutAccess, listSentRequests);
router.get('/requests/sent/:requestId/position', rejectWithoutAccess, getSentPosition);
router.get('/requests/received', rejectWithoutAccess, listReceivedRequests);
router.get('/requests/received/pending', rejectWithoutAccess, listPendingRequests);
router.get('/requests/received/:requestId/position', rejectWithoutAccess, getReceivedPosition);
router.post('/requests/waiting', rejectWithoutAccess, getWaitingChat);
router.post('/emails/deliverability', rejectWithoutAccess, checkDeliverability);
router.get('/requests/:requestId', getRequestForSubject);
router.get('/requests/:requestId/progress', rejectWithoutAccess, getRequestProgress);
router.get('/requests/:requestId/files/:fileId', getRequestFile);
router.post('/requests/:requestId/seen', rejectWithoutAccess, markRequestSeen);
router.post('/requests/received/:requestId/seen', rejectWithoutAccess, markReceivedSeen);
router.post('/requests/:requestId/hide', rejectWithoutAccess, hideSentChat);
router.post('/requests/received/:requestId/hide', rejectWithoutAccess, hideReceivedChat);
router.post('/requests/:requestId/title', rejectWithoutAccess, renameSentChat);
router.post('/requests/received/:requestId/title', rejectWithoutAccess, renameReceivedChat);
router.post('/requests/:requestId/decisions', rejectWithoutAccess, decideQuestions);
router.post('/requests/received/:requestId/reopen', rejectWithoutAccess, reopenDecisions);
router.post('/requests/:requestId/questions', rejectWithoutAccess, rejectWithoutUsage, addQuestion);
router.post('/requests/:requestId/questions/:questionId/cancel', rejectWithoutAccess, cancelQuestion);
router.post('/requests/:requestId/questions/:questionId/visibility', rejectWithoutAccess, setQuestionVisibility);
router.post('/requests/:requestId/questions/:questionId/comment', rejectWithoutAccess, setAnswerComment);
router.post('/requests/:requestId/questions/:questionId/shares', rejectWithoutAccess, askToShareAnswer);
router.post('/requests/:requestId/questions/:questionId/shares/decision', rejectWithoutAccess, decideAnswerShare);
router.post('/requests/:requestId/questions/:questionId/shares/remove', rejectWithoutAccess, removeAnswerShare);

export default router;
