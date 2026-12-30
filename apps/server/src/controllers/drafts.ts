import { Request, Response } from 'express';
import {
  type AskChatState,
  type DraftBody,
  type DraftRecord,
  HttpStatus,
  type UploadDraftFileInput,
  type UploadedDraftFile,
} from '@gtp/shared';
import {
  DRAFT_EMAIL_MAX,
  DRAFT_ERRORS,
  DRAFT_EVENTS_MAX_BYTES,
  DRAFT_ID_PATTERN,
  DRAFT_TITLE_MAX,
  ERROR_MESSAGES,
  QUESTION_ERRORS,
  TEAM_ERRORS,
} from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { chatFiles, isReadableFile, Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { DraftModel } from '@/models';
import { saveUploadedFile } from '@/services/requests/request-files';
import { spaceOf } from '@/services/teams/space';

const isChatState = (chat: unknown): chat is AskChatState =>
  typeof chat === 'object' &&
  chat !== null &&
  Array.isArray((chat as AskChatState).transcript) &&
  Array.isArray((chat as AskChatState).questions);

export const listDrafts = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const space = await spaceOf(req, session);
    if (!space) return res.status(HttpStatus.Ok).json([]);

    const drafts = (
      await DraftModel.find({ owner: session.googleSub, teamId: space.teamId }).sort({ updatedAt: -1 }).lean()
    ).filter((draft) => isChatState(draft.chat));
    const records: DraftRecord[] = drafts.map((draft) => ({
      id: draft.draftId,
      title: draft.title,
      chat: draft.chat,
      requesterEmail: draft.requesterEmail,
      subjectEmail: draft.subjectEmail,
      revision: draft.revision ?? 0, // drafts saved before revisions existed
      updatedAt: draft.updatedAt.toISOString(),
    }));
    return res.status(HttpStatus.Ok).json(records);
  } catch (error) {
    Logger.error('listing drafts failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const saveDraft = async (req: Request, res: Response) => {
  const draftId = String(req.params.draftId);
  const { title, chat, requesterEmail, subjectEmail, revision } = (req.body ?? {}) as Partial<DraftBody>;
  if (
    !DRAFT_ID_PATTERN.test(draftId) ||
    typeof title !== 'string' ||
    !isChatState(chat) ||
    typeof requesterEmail !== 'string' ||
    (subjectEmail !== undefined && typeof subjectEmail !== 'string') ||
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  ) {
    return res.status(HttpStatus.BadRequest).json({ error: DRAFT_ERRORS.invalid });
  }
  if (Buffer.byteLength(JSON.stringify(chat)) > DRAFT_EVENTS_MAX_BYTES) {
    return res.status(HttpStatus.UnprocessableEntity).json({ error: DRAFT_ERRORS.tooLarge });
  }

  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const owner = session.googleSub;
    const subject = subjectEmail?.trim().slice(0, DRAFT_EMAIL_MAX);
    const space = await spaceOf(req, session);
    if (!space) return res.status(HttpStatus.Forbidden).json({ error: TEAM_ERRORS.notMember });

    const stored = await DraftModel.findOne({ owner, draftId }, { revision: 1 }).lean();
    // A slow older save arriving after a newer one must not undo it.
    if (stored && stored.revision >= revision) return res.status(HttpStatus.Ok).json({ ok: true });

    await DraftModel.updateOne(
      { owner, draftId },
      {
        $set: {
          title: title.trim().slice(0, DRAFT_TITLE_MAX),
          chat,
          requesterEmail: requesterEmail.trim().slice(0, DRAFT_EMAIL_MAX),
          revision,
          updatedAt: new Date(),
        },
        $setOnInsert: {
          createdAt: new Date(),
          teamId: space.teamId,
          ...(subject && { subjectEmail: subject, subjectEmailHash: lookupHash(subject) }),
        },
      },
      { upsert: true },
    );
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('saving a draft failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const deleteDraft = async (req: Request, res: Response) => {
  const draftId = String(req.params.draftId);
  if (!DRAFT_ID_PATTERN.test(draftId)) return res.status(HttpStatus.BadRequest).json({ error: DRAFT_ERRORS.invalid });

  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    await DraftModel.deleteOne({ owner: session.googleSub, draftId });
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('deleting a draft failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const detachDraft = async (req: Request, res: Response) => {
  const draftId = String(req.params.draftId);
  if (!DRAFT_ID_PATTERN.test(draftId)) return res.status(HttpStatus.BadRequest).json({ error: DRAFT_ERRORS.invalid });

  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    await DraftModel.updateOne(
      { owner: session.googleSub, draftId },
      { $unset: { subjectEmail: '', subjectEmailHash: '' }, $set: { updatedAt: new Date() } },
    );
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('detaching a draft failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const uploadDraftFile = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const [file] = chatFiles([(req.body as Partial<UploadDraftFileInput> | undefined)?.file]) ?? [];
    if (!file || !isReadableFile(file)) {
      return res.status(HttpStatus.BadRequest).json({ error: QUESTION_ERRORS.files });
    }
    const uploaded: UploadedDraftFile = { fileId: await saveUploadedFile(session.googleSub, file) };
    return res.status(HttpStatus.Created).json(uploaded);
  } catch (error) {
    Logger.error('uploading a draft file failed:', error instanceof Error ? error.name : 'unknown');
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
