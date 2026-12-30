import { Request, Response } from 'express';
import {
  CHARACTER_COLOURS,
  CHARACTER_FACES,
  CHARACTER_SHAPES,
  type CharacterBody,
  type CharacterLook,
  HttpStatus,
  PROFILE_PICTURE_TYPES,
  type SavedCharacter,
  type UploadedPicture,
} from '@gtp/shared';
import { trusted } from 'mongoose';
import { deleteProfilePicture, profilePictureUrl, saveProfilePicture } from '@/API';
import { BLOG_IMAGE_SIGNATURES, CHARACTER_ERRORS, ERROR_MESSAGES } from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { AccountModel, RequestModel, TeamMemberModel } from '@/models';
import { inboxFilter, sentFilter } from '@/services/requests/requests';
import { membershipOf } from '@/services/teams/teams';

const isIndex = (value: unknown, count: number): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) < count;

const lookOf = (look: unknown): CharacterLook | null | undefined => {
  if (look === null) return null;
  const { shape, colour, face } = (look ?? {}) as Partial<Record<keyof CharacterLook, unknown>>;
  if (!isIndex(shape, CHARACTER_SHAPES) || !isIndex(colour, CHARACTER_COLOURS) || !isIndex(face, CHARACTER_FACES))
    return undefined;
  return { shape, colour, face };
};

export const listCharacters = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const membership = await membershipOf(session);
    const owners = [
      { requesterEmail: session.email },
      ...(membership ? [{ requesterEmail: session.email, teamId: membership.teamId }] : []),
    ];
    const [asked, askers, teammates] = await Promise.all([
      RequestModel.find({ $or: owners.map(sentFilter) }, { _id: 0, subjectEmail: 1, requesterEmail: 1 }).lean(),
      RequestModel.find(inboxFilter(session), { _id: 0, requesterEmail: 1 }).lean(),
      membership
        ? TeamMemberModel.find({ teamId: membership.teamId, removedAt: null }, { _id: 0, email: 1 }).lean()
        : [],
    ]);
    const people = new Set([
      session.email,
      ...asked.flatMap(({ subjectEmail, requesterEmail }) => [subjectEmail, requesterEmail]),
      ...askers.map(({ requesterEmail }) => requesterEmail),
      ...teammates.map(({ email }) => email),
    ]);
    const accounts = await AccountModel.find(
      {
        emailHash: trusted({ $in: [...people].map(lookupHash) }),
        $or: [{ character: trusted({ $ne: null }) }, { picture: trusted({ $ne: null }) }],
      },
      { _id: 0, email: 1, character: 1, picture: 1 },
    ).lean();
    const characters: SavedCharacter[] = accounts.map(({ email, character, picture }) => ({
      email,
      look: character ? { shape: character.shape, colour: character.colour, face: character.face } : null,
      picture: picture ? profilePictureUrl(picture) : null,
    }));
    return res.status(HttpStatus.Ok).json(characters);
  } catch (error) {
    Logger.error('listing characters failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const setCharacter = async (req: Request, res: Response) => {
  const { look } = (req.body ?? {}) as Partial<Record<keyof CharacterBody, unknown>>;
  const picked = lookOf(look);
  if (picked === undefined) return res.status(HttpStatus.BadRequest).json({ error: CHARACTER_ERRORS.invalid });

  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    await AccountModel.updateOne({ googleSub: session.googleSub }, { $set: { character: picked } });
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('saving a character failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const isProfilePicture = (mimeType: string, data: unknown): data is Buffer =>
  Buffer.isBuffer(data) && PROFILE_PICTURE_TYPES.includes(mimeType) && Boolean(BLOG_IMAGE_SIGNATURES[mimeType]?.(data));

const replacePicture = async (googleSub: string, picture: string | null): Promise<void> => {
  const previous = await AccountModel.findOneAndUpdate(
    { googleSub },
    { $set: { picture } },
    { projection: { picture: 1 } },
  );
  if (previous?.picture) await deleteProfilePicture(previous.picture);
};

export const uploadPicture = async (req: Request, res: Response) => {
  const mimeType = req.get('content-type')?.split(';')[0].trim() ?? '';
  const data: unknown = req.body;
  if (!isProfilePicture(mimeType, data))
    return res.status(HttpStatus.BadRequest).json({ error: CHARACTER_ERRORS.badPicture });

  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    const name = await saveProfilePicture(mimeType, data);
    await replacePicture(session.googleSub, name);
    const uploaded: UploadedPicture = { picture: profilePictureUrl(name) };
    return res.status(HttpStatus.Ok).json(uploaded);
  } catch (error) {
    Logger.error('saving a profile picture failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const removePicture = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    await replacePicture(session.googleSub, null);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('removing a profile picture failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
