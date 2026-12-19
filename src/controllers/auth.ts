import { randomBytes } from 'node:crypto';
import { Request, Response } from 'express';
import {
  GOOGLE_NONCE_MAX_AGE_MS,
  GoogleSignInInput,
  HttpStatus,
  INVITATION_REQUIRED,
  type SignedInAccount,
  type SignOutInput,
} from '@gtp/shared';
import { ACCESS_ERRORS, ERROR_MESSAGES, GOOGLE_NONCE_BYTES, GOOGLE_NONCE_COOKIE, UNKNOWN_ERROR } from '@/constants';
import { clearCookie, setCookie } from '@/functions/http';
import { Logger, messageFrom } from '@/functions/utils';
import { grantAccessOnSignIn, hasGuestAccess } from '@/services/access/access';
import {
  accountForSignIn,
  endSessions,
  securityEventSubjects,
  sessionAccountsOf,
  sessionFor,
} from '@/services/auth/google-auth';
import {
  activeEntryOf,
  addSession,
  hasRoomFor,
  removeAllSessions,
  removeSession,
  sessionEntriesFrom,
} from '@/services/auth/session-cookie';
import { attentionOf } from '@/services/requests/attention';
import { hasOpenTeamInvite } from '@/services/teams/invites';
import { sessionFromRequest } from '@/middlewares/requireSession';
import type { AccountDocument } from '@/types';

const userOf = (
  session: Pick<AccountDocument, 'googleSub' | 'email' | 'displayName' | 'avatarUrl' | 'accessGrantedAt'>,
) => ({
  id: session.googleSub,
  email: session.email,
  displayName: session.displayName,
  avatarUrl: session.avatarUrl,
  hasAccess: !INVITATION_REQUIRED || Boolean(session.accessGrantedAt),
});

export const issueGoogleNonce = (_req: Request, res: Response) => {
  const nonce = randomBytes(GOOGLE_NONCE_BYTES).toString('base64url');
  setCookie(res, GOOGLE_NONCE_COOKIE, nonce, GOOGLE_NONCE_MAX_AGE_MS, true);
  return res.status(HttpStatus.Ok).json({ nonce });
};

export const signInWithGoogle = async (req: Request, res: Response) => {
  const { credential } = (req.body ?? {}) as Partial<GoogleSignInInput>;
  if (typeof credential !== 'string' || !credential) {
    return res.status(HttpStatus.BadRequest).json({ error: ERROR_MESSAGES.signInFailed });
  }

  try {
    const account = await accountForSignIn(credential, String(req.signedCookies?.[GOOGLE_NONCE_COOKIE] ?? ''));
    clearCookie(res, GOOGLE_NONCE_COOKIE);
    if (!hasRoomFor(req, account.googleSub)) {
      return res.status(HttpStatus.BadRequest).json({ error: ERROR_MESSAGES.tooManyAccounts });
    }
    const granted = await grantAccessOnSignIn(req, res, account);
    if (INVITATION_REQUIRED && !granted && !(await hasOpenTeamInvite(account.email))) {
      return res.status(HttpStatus.Forbidden).json({ error: ACCESS_ERRORS.notInvited, email: account.email });
    }
    await account.save();
    addSession(req, res, account.googleSub);
    return res.status(HttpStatus.Ok).json({ user: userOf(account) });
  } catch (error) {
    Logger.error('sign-in failed:', error);
    return res.status(HttpStatus.Unauthorized).json({ error: ERROR_MESSAGES.signInFailed });
  }
};

export const currentSession = async (req: Request, res: Response) => {
  try {
    const session = await sessionFromRequest(req);
    const guestAccess = !session && (await hasGuestAccess(req));
    const expiredSessions = !session && sessionEntriesFrom(req).length > 0;
    return res.status(HttpStatus.Ok).json({ user: session ? userOf(session) : null, guestAccess, expiredSessions });
  } catch (error) {
    Logger.error('session lookup failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const signOut = async (req: Request, res: Response) => {
  const { accountId } = (req.body ?? {}) as Partial<SignOutInput>;
  const entries = sessionEntriesFrom(req);
  const entry =
    typeof accountId === 'string' && accountId
      ? entries.find(({ googleSub }) => googleSub === accountId)
      : activeEntryOf(req, entries);
  if (!entry) return res.status(HttpStatus.Ok).json({ ok: true });

  removeSession(req, res, entry.googleSub);
  try {
    const session = await sessionFor(entry);
    if (session) await endSessions(session.googleSub);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('sign-out failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const signOutAll = async (req: Request, res: Response) => {
  const entries = sessionEntriesFrom(req);
  removeAllSessions(res);
  try {
    const sessions = await sessionAccountsOf(entries);
    await Promise.all(sessions.filter(({ live }) => live).map(({ account }) => endSessions(account.googleSub)));
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('sign-out of all accounts failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const listSignedInAccounts = async (req: Request, res: Response) => {
  try {
    const sessions = await sessionAccountsOf(sessionEntriesFrom(req));
    const accounts = await Promise.all(
      sessions.map(async ({ account, live }): Promise<SignedInAccount> => {
        const attention = live ? await attentionOf(account) : { waiting: 0, newAnswers: 0 };
        return {
          id: account.googleSub,
          email: account.email,
          displayName: account.displayName,
          avatarUrl: account.avatarUrl,
          expired: !live,
          ...attention,
        };
      }),
    );
    return res.status(HttpStatus.Ok).json({ accounts });
  } catch (error) {
    Logger.error('listing signed-in accounts failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const receiveSecurityEvent = async (req: Request, res: Response) => {
  const event = await securityEventSubjects(typeof req.body === 'string' ? req.body.trim() : '').catch(
    (error: unknown) => {
      Logger.error('security event rejected:', messageFrom(error, UNKNOWN_ERROR));
      return null;
    },
  );
  if (!event) return res.sendStatus(HttpStatus.BadRequest);

  try {
    await Promise.all(event.subjects.map((sub) => endSessions(sub, event.issuedAt)));
    return res.sendStatus(HttpStatus.Accepted);
  } catch (error) {
    Logger.error('ending sessions for a security event failed:', error);
    return res.sendStatus(HttpStatus.ServerError);
  }
};
