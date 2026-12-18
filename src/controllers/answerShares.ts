import { Request, Response } from 'express';
import { trusted } from 'mongoose';
import { ANSWER_SHARE_STATE, ANSWER_SHARES_MAX, EMAIL_PATTERN, HttpStatus } from '@gtp/shared';
import { ERROR_MESSAGES, REQUEST_ERRORS } from '@/constants';
import { hmacText } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { RequestModel } from '@/models';
import { grantAccessToEmail } from '@/services/access/access';
import { isBlockedBy } from '@/services/blocked-emails/blocked-emails';
import { touched } from '@/services/requests/activity';
import { sendShareApprovedEmail, sendShareAskedEmail } from '@/services/requests/notifications';
import { requestQuestionView } from '@/services/requests/request-views';
import { findQuestion, findRequest, isAskerOf, isSubjectOf } from '@/services/requests/requests';
import type { AnswerShareRecord } from '@/types';

const emailFrom = (value: unknown): string => (typeof value === 'string' ? value.trim().toLowerCase() : '');

export const askToShareAnswer = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    const question = found && findQuestion(found, req.params.questionId);
    if (!found || found.askerHiddenAt)
      return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    if (!question) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    if (!(await isAskerOf(session, found))) {
      return res.status(HttpStatus.Forbidden).json({ error: REQUEST_ERRORS.shareNotAsker });
    }
    if (await isBlockedBy(found.requesterEmail, found)) {
      return res.status(HttpStatus.Forbidden).json({ error: REQUEST_ERRORS.shareBlocked });
    }
    if (!question.artifact) return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.shareNotAnswered });
    if (found.subjectHiddenAt) return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.shareClosed });

    const email = emailFrom((req.body as { email?: unknown } | undefined)?.email);
    if (!EMAIL_PATTERN.test(email)) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.shareEmailInvalid });
    }
    if (email === found.requesterEmail.toLowerCase() || email === found.subjectEmail.toLowerCase()) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.shareSelf });
    }

    const shares = question.shares ?? [];
    const asked = shares.find((share) => share.email === email);
    if (asked?.state === ANSWER_SHARE_STATE.declined) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.shareDeclined });
    }
    if (asked) return res.status(HttpStatus.Ok).json(requestQuestionView(found, question, false));
    if (shares.length >= ANSWER_SHARES_MAX) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.shareTooMany });
    }

    const emailHash = hmacText(`${question.questionId}:${email}`);
    const next: AnswerShareRecord = {
      email,
      emailHash,
      state: ANSWER_SHARE_STATE.waiting,
      requestedAt: new Date(),
      decidedAt: null,
    };
    const updated = await RequestModel.findOneAndUpdate(
      {
        requestId: found.requestId,
        askerHiddenAt: null,
        subjectHiddenAt: null,
        questions: trusted({
          $elemMatch: {
            questionId: question.questionId,
            'shares.emailHash': { $ne: emailHash },
            [`shares.${ANSWER_SHARES_MAX - 1}`]: { $exists: false },
          },
        }),
      },
      { $push: { 'questions.$.shares': next }, $set: touched() },
      { new: true },
    );
    const saved = updated && findQuestion(updated, question.questionId);
    if (!saved) return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.shareChanged });
    sendShareAskedEmail(updated, email);
    return res.status(HttpStatus.Ok).json(requestQuestionView(updated, saved, false));
  } catch (error) {
    Logger.error('asking to share an answer failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const decideAnswerShare = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    const question = found && findQuestion(found, req.params.questionId);
    if (!found || found.subjectHiddenAt) {
      return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    }
    if (!question) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    if (!isSubjectOf(session, found)) {
      return res.status(HttpStatus.Forbidden).json({ error: REQUEST_ERRORS.shareNotSubject });
    }

    const { email: rawEmail, approve } = (req.body ?? {}) as { email?: unknown; approve?: unknown };
    if (typeof approve !== 'boolean') {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.shareDecisionInvalid });
    }
    const email = emailFrom(rawEmail);
    const share = question.shares?.find((each) => each.email === email);
    if (!share) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.shareNotFound });

    const state = approve ? ANSWER_SHARE_STATE.approved : ANSWER_SHARE_STATE.declined;
    const emailHash = hmacText(`${question.questionId}:${email}`);
    const newlyApproved = approve && share.state !== ANSWER_SHARE_STATE.approved;
    const updated = await RequestModel.findOneAndUpdate(
      {
        requestId: found.requestId,
        subjectHiddenAt: null,
        questions: trusted({ $elemMatch: { questionId: question.questionId, 'shares.emailHash': emailHash } }),
      },
      {
        $set: {
          'questions.$[question].shares.$[share].state': state,
          'questions.$[question].shares.$[share].decidedAt': new Date(),
          ...touched(),
        },
      },
      { new: true, arrayFilters: [{ 'question.questionId': question.questionId }, { 'share.emailHash': emailHash }] },
    );
    const saved = updated && findQuestion(updated, question.questionId);
    if (!saved) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.shareNotFound });
    if (newlyApproved) {
      await grantAccessToEmail(email);
      sendShareApprovedEmail(updated, saved, email);
    }
    return res.status(HttpStatus.Ok).json(requestQuestionView(updated, saved, true));
  } catch (error) {
    Logger.error('deciding an answer share failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const removeAnswerShare = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    const question = found && findQuestion(found, req.params.questionId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    if (!question) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    const asSubject = isSubjectOf(session, found) && !found.subjectHiddenAt;
    const asAsker = !found.askerHiddenAt && (await isAskerOf(session, found));
    if (!asSubject && !asAsker) {
      return res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    }

    const email = emailFrom((req.body as { email?: unknown } | undefined)?.email);
    const emailHash = hmacText(`${question.questionId}:${email}`);
    const updated = await RequestModel.findOneAndUpdate(
      { requestId: found.requestId, 'questions.questionId': question.questionId },
      {
        $pull: {
          'questions.$.shares': asSubject ? { emailHash } : { emailHash, state: { $ne: ANSWER_SHARE_STATE.declined } },
        },
        $set: touched(),
      },
      { new: true },
    );
    const saved = updated && findQuestion(updated, question.questionId);
    if (!saved) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    return res.status(HttpStatus.Ok).json(requestQuestionView(updated, saved, asSubject));
  } catch (error) {
    Logger.error('removing an answer share failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
