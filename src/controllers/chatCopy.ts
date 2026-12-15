import { Request, Response } from 'express';
import { HttpStatus } from '@gtp/shared';
import { ERROR_MESSAGES, QUESTION_ERRORS } from '@/constants';
import { Logger } from '@/functions/utils';
import { chatCopy, languageCode } from '@/services/chat-copy/chat-copy';

export const getChatCopy = async (req: Request, res: Response) => {
  try {
    const language = languageCode(req.params.language);
    if (!language) return res.status(HttpStatus.BadRequest).json({ error: QUESTION_ERRORS.language });
    const copy = await chatCopy(language);
    if (!copy) return res.status(HttpStatus.BadGateway).json({ error: QUESTION_ERRORS.copyUnavailable });
    return res.status(HttpStatus.Ok).json(copy);
  } catch (error) {
    Logger.error('getting the chat copy failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
