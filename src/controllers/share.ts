import { Request, Response } from 'express';
import { HttpStatus } from '@gtp/shared';
import { ERROR_MESSAGES, REQUEST_ERRORS } from '@/constants';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { askerWording, findQuestion, findRequest, isSubjectOf } from '@/services/requests/requests';
import { findSharedAnswer, isShared, shareLinkFor, shareNameOf } from '@/services/share/share-link';
import { answerPreviewOf } from '@/services/share/share-preview';

export const getAnswerShareLink = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    const question = found && findQuestion(found, req.params.questionId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    if (!question) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    if (!isSubjectOf(session, found)) {
      return res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    }
    if (!isShared(question)) return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.notPublic });

    return res.status(HttpStatus.Ok).json(await shareLinkFor(found, question));
  } catch (error) {
    Logger.error('getting the answer share link failed:', error);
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
