import { HttpStatus, INVITATION_REQUIRED } from '@gtp/shared';
import { NextFunction, Request, Response } from 'express';
import { HydratedDocument } from 'mongoose';
import { ACCESS_ERRORS, ERROR_MESSAGES } from '@/constants';
import { hasGuestAccess, heldInviteFrom } from '@/services/access/access';
import { verifiedEmailFrom } from '@/services/auth/email-code';
import { sessionAccountsOf, sessionFor } from '@/services/auth/google-auth';
import { activeEntryOf, chosenAccountOf, sessionEntriesFrom } from '@/services/auth/session-cookie';
import type { AccountDocument, Caller } from '@/types';

export const sessionFromRequest = async (req: Request): Promise<HydratedDocument<AccountDocument> | null> => {
  const entries = sessionEntriesFrom(req);
  if (chosenAccountOf(req)) return sessionFor(activeEntryOf(req, entries));
  return (await sessionAccountsOf(entries)).find(({ live }) => live)?.account ?? null;
};

export const callerOf = async (req: Request): Promise<Caller | null> => {
  const session = await sessionFromRequest(req);
  if (session) return { by: session.email, email: session.email };
  const email = verifiedEmailFrom(req);
  if (email) return { by: email, email };
  const invite = heldInviteFrom(req);
  return invite ? { by: `invite:${invite}`, email: null } : null;
};

export const rejectUnlessSignedIn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  if (await sessionFromRequest(req)) next();
  else res.status(HttpStatus.Unauthorized).json({ error: ERROR_MESSAGES.signInRequired });
};

export const rejectWithoutAccess = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const session = await sessionFromRequest(req);
  if (session) {
    if (!INVITATION_REQUIRED || session.accessGrantedAt) next();
    else res.status(HttpStatus.Forbidden).json({ error: ACCESS_ERRORS.inviteRequired });
  } else if (await hasGuestAccess(req)) next();
  else res.status(HttpStatus.Unauthorized).json({ error: ERROR_MESSAGES.signInRequired });
};

export const requireSession = async (
  req: Request,
  res: Response,
): Promise<HydratedDocument<AccountDocument> | null> => {
  const session = await sessionFromRequest(req);
  if (!session) {
    res.status(HttpStatus.Unauthorized).json({ error: ERROR_MESSAGES.signInRequired });
    return null;
  }
  return session;
};
