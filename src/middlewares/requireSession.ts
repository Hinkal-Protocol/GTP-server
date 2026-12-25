import { HttpStatus } from '@gtp/shared';
import { NextFunction, Request, Response } from 'express';
import { HydratedDocument } from 'mongoose';
import { ERROR_MESSAGES } from '@/constants';
import { verifiedEmailFrom } from '@/services/auth/email-code';
import { sessionAccountsOf, sessionFor } from '@/services/auth/google-auth';
import { activeEntryOf, chosenAccountOf, sessionEntriesFrom } from '@/services/auth/session-cookie';
import type { AccountDocument } from '@/types';

export const sessionFromRequest = async (req: Request): Promise<HydratedDocument<AccountDocument> | null> => {
  const entries = sessionEntriesFrom(req);
  if (chosenAccountOf(req)) return sessionFor(activeEntryOf(req, entries));
  return (await sessionAccountsOf(entries)).find(({ live }) => live)?.account ?? null;
};

export const callerEmailOf = async (req: Request): Promise<string | null> =>
  (await sessionFromRequest(req))?.email ?? verifiedEmailFrom(req);

export const rejectUnlessSignedIn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  if (await sessionFromRequest(req)) next();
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
