import { Request, Response } from 'express';
import { HttpStatus, QUESTION_MAX_LENGTH, SAVED_QUESTIONS_MAX, type SavedQuestionBody } from '@gtp/shared';
import { ERROR_MESSAGES, SAVED_QUESTION_ERRORS, TEAM_ERRORS } from '@/constants';
import { hmacText } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { SavedQuestionModel } from '@/models';
import { spaceOf } from '@/services/teams/space';

export const listSavedQuestions = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const space = await spaceOf(req, session);
    if (!space) return res.status(HttpStatus.Ok).json([]);

    const saved = await SavedQuestionModel.find({ owner: space.teamId ?? session.googleSub }, { _id: 0, text: 1 })
      .sort({ createdAt: -1 })
      .limit(SAVED_QUESTIONS_MAX)
      .lean();
    return res.status(HttpStatus.Ok).json(saved.map((question) => question.text));
  } catch (error) {
    Logger.error('listing saved questions failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const setSavedQuestion = async (req: Request, res: Response) => {
  const { text, saved } = (req.body ?? {}) as Partial<SavedQuestionBody>;
  const question = typeof text === 'string' ? text.trim() : '';
  if (!question || question.length > QUESTION_MAX_LENGTH || typeof saved !== 'boolean')
    return res.status(HttpStatus.BadRequest).json({ error: SAVED_QUESTION_ERRORS.invalid });

  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const space = await spaceOf(req, session);
    if (!space) return res.status(HttpStatus.Forbidden).json({ error: TEAM_ERRORS.notMember });
    const owner = space.teamId ?? session.googleSub;
    const match = { owner, textHash: hmacText(`${owner}:${question}`) };

    if (!saved) {
      await SavedQuestionModel.deleteOne(match);
      return res.status(HttpStatus.Ok).json({ ok: true });
    }
    const exists = await SavedQuestionModel.exists(match);
    if (!exists && (await SavedQuestionModel.countDocuments({ owner })) >= SAVED_QUESTIONS_MAX)
      return res.status(HttpStatus.UnprocessableEntity).json({ error: SAVED_QUESTION_ERRORS.full });

    await SavedQuestionModel.updateOne(
      match,
      { $setOnInsert: { text: question, createdAt: new Date() } },
      { upsert: true },
    );
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('saving a question failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
