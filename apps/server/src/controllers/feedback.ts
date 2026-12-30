import { Request, Response } from 'express';
import {
  type ChatTurn,
  DEPLOYMENT_MODE,
  FEEDBACK_CHAT_MAX,
  FEEDBACK_KIND,
  FEEDBACK_NOTE_MIN,
  FEEDBACK_RATING,
  type FeedbackKind,
  type FeedbackRating,
  HttpStatus,
  withoutRefs,
} from '@gtp/shared';
import { trusted } from 'mongoose';
import {
  ADMIN_DEPLOYMENTS,
  ERROR_MESSAGES,
  FEEDBACK_ERRORS,
  FEEDBACK_NOTE_MAX,
  FEEDBACK_TARGET_MAX,
  FEEDBACK_TEXT_MAX,
} from '@/constants';
import { hmacText, lookupHash } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { callerEmailOf } from '@/middlewares/requireSession';
import { FeedbackModel, RequestModel } from '@/models';

const KINDS: readonly unknown[] = Object.values(FEEDBACK_KIND);
const RATINGS: readonly unknown[] = Object.values(FEEDBACK_RATING);

const trimmed = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const chatOf = (value: unknown): ChatTurn[] =>
  (Array.isArray(value) ? value : [])
    .map((turn) => (turn ?? {}) as Record<string, unknown>)
    .filter((turn) => turn.from === 'asker' || turn.from === 'gtp')
    .map((turn) => ({ from: turn.from as ChatTurn['from'], text: trimmed(turn.text, FEEDBACK_TEXT_MAX) }))
    .filter((turn) => turn.text)
    .slice(-FEEDBACK_CHAT_MAX);

export const rateFeedback = async (req: Request, res: Response) => {
  const { kind, target, text, rating, note, chat } = (req.body ?? {}) as Record<string, unknown>;
  const item = {
    kind: kind as FeedbackKind,
    target: trimmed(target, FEEDBACK_TARGET_MAX),
    text: trimmed(text, FEEDBACK_TEXT_MAX),
  };
  const remark = trimmed(note, FEEDBACK_NOTE_MAX);
  if (!KINDS.includes(kind) || !item.target || !item.text || (rating !== null && !RATINGS.includes(rating)))
    return res.status(HttpStatus.BadRequest).json({ error: FEEDBACK_ERRORS.invalid });
  if (rating === FEEDBACK_RATING.dislike && remark.length < FEEDBACK_NOTE_MIN)
    return res.status(HttpStatus.BadRequest).json({ error: FEEDBACK_ERRORS.noteRequired });

  try {
    const email = await callerEmailOf(req);
    if (!email) return res.status(HttpStatus.Unauthorized).json({ error: ERROR_MESSAGES.signInRequired });
    const match = {
      byHash: lookupHash(email),
      kind: item.kind,
      target: item.target,
      textHash: hmacText(`${email}:${item.text}`),
    };
    if (rating === null) {
      await FeedbackModel.deleteOne(match);
    } else {
      await FeedbackModel.updateOne(
        match,
        {
          $set: {
            email,
            rating: rating as FeedbackRating,
            note: remark,
            chat: remark ? chatOf(chat) : [],
            deployment: DEPLOYMENT_MODE,
            updatedAt: new Date(),
          },
          $setOnInsert: { text: item.text, createdAt: new Date() },
        },
        { upsert: true },
      );
    }
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('saving feedback failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const listFeedback = async (_req: Request, res: Response) => {
  const deployment = trusted({ $in: ADMIN_DEPLOYMENTS });
  try {
    const [likes, dislikes, entries] = await Promise.all([
      FeedbackModel.countDocuments({ rating: FEEDBACK_RATING.like, deployment }),
      FeedbackModel.countDocuments({ rating: FEEDBACK_RATING.dislike, deployment }),
      FeedbackModel.find(
        { deployment, $or: [{ rating: FEEDBACK_RATING.dislike }, { note: trusted({ $ne: '' }) }] },
        { _id: 0, email: 1, kind: 1, target: 1, text: 1, rating: 1, note: 1, chat: 1, updatedAt: 1 },
      )
        .sort({ updatedAt: -1 })
        .lean(),
    ]);
    // An answer's target is its questionId; show the summary that was rated.
    const questionIds = entries
      .filter((entry) => entry.kind === FEEDBACK_KIND.answer || entry.kind === FEEDBACK_KIND.report)
      .map((entry) => entry.target);
    const requests = await RequestModel.find(
      { 'questions.questionId': trusted({ $in: questionIds }) },
      { _id: 0, questions: 1 },
    ).lean();
    const answers = new Map(
      requests
        .flatMap((request) => request.questions)
        .filter((question) => question.artifact)
        .map((question) => [question.questionId, withoutRefs(question.artifact?.disclosure.summary ?? '')]),
    );
    return res.status(HttpStatus.Ok).json({
      likes,
      dislikes,
      entries: entries.map((entry) => ({
        ...entry,
        answer:
          entry.kind === FEEDBACK_KIND.answer || entry.kind === FEEDBACK_KIND.report
            ? (answers.get(entry.target) ?? null)
            : null,
      })),
    });
  } catch (error) {
    Logger.error('listing feedback failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
