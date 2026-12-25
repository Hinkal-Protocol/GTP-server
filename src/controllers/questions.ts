import { Request, Response } from 'express';
import {
  CHAT_FILES_MAX,
  CHAT_FILES_MAX_BYTES,
  type ChatFileInput,
  type DraftOverlapsInput,
  type FollowUpQuestionsInput,
  HttpStatus,
  QUESTION_MAX_LENGTH,
  REQUEST_QUESTIONS_MAX,
  type SharpenQuestionInput,
  type UnderstandMessageInput,
} from '@gtp/shared';
import {
  ERROR_MESSAGES,
  FILE_TEXT_MAX_LENGTH,
  FOLLOW_UP_CONTEXT_QUESTIONS,
  QUESTION_ERRORS,
  UNDERSTAND_HISTORY_MAX_CHARS,
} from '@/constants';
import { chatFiles, fileIdsOf, Logger } from '@/functions/utils';
import { sessionFromRequest } from '@/middlewares/requireSession';
import { verifiedEmailFrom } from '@/services/auth/email-code';
import { updateAskerProfile } from '@/services/questions/asker-profile';
import { languageCode } from '@/services/chat-copy/chat-copy';
import { chatTurns } from '@/services/questions/chat-turns';
import { draftOverlaps } from '@/services/questions/draft-overlaps';
import { answeredInChat, followUpQuestions } from '@/services/questions/follow-ups';
import { spaceOf } from '@/services/teams/space';
import { sharpenQuestion as sharpen } from '@/services/questions/sharpen-question';
import { understandMessage } from '@/services/questions/understand-message';
import { uploadedChatFiles } from '@/services/requests/request-files';

export const sharpenQuestion = async (req: Request, res: Response) => {
  try {
    const raw = (req.body as Partial<SharpenQuestionInput> | undefined)?.question;
    const question = (typeof raw === 'string' ? raw : '').replace(/\s+/g, ' ').trim();
    if (!question) return res.status(HttpStatus.BadRequest).json({ error: QUESTION_ERRORS.required });
    if (question.length > QUESTION_MAX_LENGTH) {
      return res.status(HttpStatus.BadRequest).json({ error: QUESTION_ERRORS.tooLong });
    }

    return res.status(HttpStatus.Ok).json(await sharpen(question));
  } catch (error) {
    Logger.error('sharpening a question failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const suggestFollowUps = async (req: Request, res: Response) => {
  try {
    const body = (req.body as Partial<FollowUpQuestionsInput> | undefined) ?? {};
    const questions = (Array.isArray(body.questions) ? body.questions : [])
      .filter((question): question is string => typeof question === 'string')
      .map((question) => question.replace(/\s+/g, ' ').trim().slice(0, QUESTION_MAX_LENGTH))
      .filter(Boolean)
      .slice(-FOLLOW_UP_CONTEXT_QUESTIONS);
    const subjectEmail = typeof body.subjectEmail === 'string' ? body.subjectEmail.trim() : '';

    const session = subjectEmail ? await sessionFromRequest(req) : null;
    const space = session ? await spaceOf(req, session) : null;
    const answered =
      session && space
        ? await answeredInChat({ requesterEmail: session.email, teamId: space.teamId }, subjectEmail)
        : [];
    if (!questions.length && !answered.length) {
      return res.status(HttpStatus.BadRequest).json({ error: QUESTION_ERRORS.required });
    }

    return res.status(HttpStatus.Ok).json(await followUpQuestions(questions, answered, languageCode(body.language)));
  } catch (error) {
    Logger.error('suggesting follow-up questions failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const findDraftOverlaps = async (req: Request, res: Response) => {
  try {
    const raw = (req.body as Partial<DraftOverlapsInput> | undefined)?.questions;
    const questions = (Array.isArray(raw) ? raw : [])
      .filter((question): question is string => typeof question === 'string')
      .map((question) => question.replace(/\s+/g, ' ').trim().slice(0, QUESTION_MAX_LENGTH))
      .filter(Boolean)
      .slice(0, REQUEST_QUESTIONS_MAX);
    if (questions.length < 2) return res.status(HttpStatus.BadRequest).json({ error: QUESTION_ERRORS.required });

    return res.status(HttpStatus.Ok).json(await draftOverlaps(questions));
  } catch (error) {
    Logger.error('finding overlapping questions failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const understandChatMessage = async (req: Request, res: Response) => {
  try {
    const body = (req.body as Partial<UnderstandMessageInput> | undefined) ?? {};
    const message = (typeof body.message === 'string' ? body.message : '').trim().slice(0, FILE_TEXT_MAX_LENGTH);
    const files = chatFiles(body.files);
    if (!files) return res.status(HttpStatus.BadRequest).json({ error: QUESTION_ERRORS.files });
    if (!message && !files.length) return res.status(HttpStatus.BadRequest).json({ error: QUESTION_ERRORS.required });
    const history = chatTurns(body.history, UNDERSTAND_HISTORY_MAX_CHARS);
    const earlier = chatFiles(body.sharedFiles) ?? [];
    const earlierIds = fileIdsOf(body.sharedFileIds) ?? [];

    const session = await sessionFromRequest(req);
    const loadShared = async (): Promise<ChatFileInput[]> => {
      const shared = [...(await uploadedChatFiles(session?.googleSub ?? null, earlierIds)), ...earlier];
      const bytes = [...files, ...shared].reduce((total, file) => total + Buffer.byteLength(file.data, 'base64'), 0);
      return files.length + shared.length <= CHAT_FILES_MAX && bytes <= CHAT_FILES_MAX_BYTES ? shared : [];
    };
    const { understood, aboutAsker } = await understandMessage(
      {
        message,
        history,
        files,
        askerProfile: session?.askerProfile ?? '',
        askerEmail: session?.email ?? verifiedEmailFrom(req),
        drafted: typeof body.drafted === 'number' ? body.drafted : 0,
      },
      loadShared,
    );
    // Saved after replying, off the response path.
    if (session && message && aboutAsker) updateAskerProfile(session, message);
    return res.status(HttpStatus.Ok).json(understood);
  } catch (error) {
    Logger.error('understanding a chat message failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
