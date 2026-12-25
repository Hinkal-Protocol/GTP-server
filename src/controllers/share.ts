import { Request, Response } from 'express';
import { type AnswerShareLink, HttpStatus } from '@gtp/shared';
import { ERROR_MESSAGES, REQUEST_ERRORS } from '@/constants';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { askerWording, findQuestion, findRequest, isSubjectOf } from '@/services/requests/requests';
import { findSharedAnswer, isShared, shareLinkOf, shareNameOf, sharePostFor } from '@/services/share/share-link';
import { answerPreviewOf } from '@/services/share/share-preview';
import type { OwnSharedAnswer } from '@/types';

const requireOwnSharedAnswer = async (req: Request, res: Response): Promise<OwnSharedAnswer | null> => {
  const session = await requireSession(req, res);
  if (!session) return null;

  const request = await findRequest(req.params.requestId);
  const question = request && findQuestion(request, req.params.questionId);
  if (!request) {
    res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    return null;
  }
  if (!question) {
    res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    return null;
  }
  if (!isSubjectOf(session, request)) {
    res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    return null;
  }
  if (!isShared(question)) {
    res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.notPublic });
    return null;
  }
  return { request, question };
};

export const getAnswerShareLink = async (req: Request, res: Response) => {
  try {
    const own = await requireOwnSharedAnswer(req, res);
    if (!own) return undefined;
    const body: AnswerShareLink = { link: shareLinkOf(own.request, own.question) };
    return res.status(HttpStatus.Ok).json(body);
  } catch (error) {
    Logger.error('getting the answer share link failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getAnswerSharePost = async (req: Request, res: Response) => {
  try {
    const own = await requireOwnSharedAnswer(req, res);
    if (!own) return undefined;
    return res.status(HttpStatus.Ok).json(await sharePostFor(own.request, own.question));
  } catch (error) {
    Logger.error('getting the answer share post failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getAnswerPreview = async (req: Request, res: Response) => {
  try {
    const found = await findSharedAnswer(String(req.params.requestId), String(req.params.questionId));
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.notFound });
    const { request, question, artifact } = found;
    return res.status(HttpStatus.Ok).json(
      answerPreviewOf({
        question: askerWording(question),
        name: await shareNameOf(request),
        disclosure: artifact.disclosure,
        image: question.shareImage,
      }),
    );
  } catch (error) {
    Logger.error('getting a shared answer preview failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
