import { Request, Response } from 'express';
import { trusted } from 'mongoose';
import { ANSWER_COMMENT_MAX_LENGTH, type AnswerCommentInput, HttpStatus } from '@gtp/shared';
import { ERROR_MESSAGES, REQUEST_ERRORS } from '@/constants';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { RequestModel } from '@/models';
import { touched } from '@/services/requests/activity';
import { requestQuestionView } from '@/services/requests/request-views';
import { findQuestion, findRequest, isSubjectOf } from '@/services/requests/requests';
import type { AnswerCommentRecord } from '@/types';

export const setAnswerComment = async (req: Request, res: Response) => {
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
      return res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    }
    if (!question.artifact) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.commentNotAnswered });
    }

    const { text: rawText } = (req.body ?? {}) as Partial<Record<keyof AnswerCommentInput, unknown>>;
    if (typeof rawText !== 'string') {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.commentInvalid });
    }
    const text = rawText.trim();
    if (text.length > ANSWER_COMMENT_MAX_LENGTH) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.commentInvalid });
    }
    if (text === (question.comment?.text ?? '')) {
      return res.status(HttpStatus.Ok).json(requestQuestionView(found, question, true));
    }

    const now = new Date();
    const comment: AnswerCommentRecord | null = text
      ? { text, addedAt: question.comment?.addedAt ?? now, editedAt: question.comment ? now : null }
      : null;
    const updated = await RequestModel.findOneAndUpdate(
      {
        requestId: found.requestId,
        subjectHiddenAt: null,
        questions: trusted({ $elemMatch: { questionId: question.questionId, artifact: { $ne: null } } }),
      },
      { $set: { 'questions.$.comment': comment, answerUnseen: true, answerSeenBy: [], ...touched() } },
      { new: true },
    );
    const saved = updated && findQuestion(updated, question.questionId);
    if (!saved) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    return res.status(HttpStatus.Ok).json(requestQuestionView(updated, saved, true));
  } catch (error) {
    Logger.error('saving an answer note failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
