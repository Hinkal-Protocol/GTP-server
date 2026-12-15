import { randomBytes } from 'node:crypto';
import { Request, Response } from 'express';
import { GOOGLE_NONCE_MAX_AGE_MS, GoogleSignInInput, HttpStatus, INVITATION_REQUIRED } from '@gtp/shared';
import {
  ACCESS_ERRORS,
  ERROR_MESSAGES,
  GOOGLE_NONCE_BYTES,
  GOOGLE_NONCE_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE_MS,
  UNKNOWN_ERROR,
} from '@/constants';
import { clearCookie, setCookie } from '@/functions/http';
import { Logger, messageFrom } from '@/functions/utils';
import { grantAccessOnSignIn, hasGuestAccess } from '@/services/access/access';
import { accountForSignIn, endSessions, securityEventSubjects, sessionCookieValue } from '@/services/auth/google-auth';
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
    const granted = await grantAccessOnSignIn(req, res, account);
    if (INVITATION_REQUIRED && !granted && !(await hasOpenTeamInvite(account.email))) {
      return res.status(HttpStatus.Forbidden).json({ error: ACCESS_ERRORS.notInvited, email: account.email });
    }
    await account.save();
    setCookie(res, SESSION_COOKIE, sessionCookieValue(account.googleSub), SESSION_MAX_AGE_MS, true);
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
    return res.status(HttpStatus.Ok).json({ user: session ? userOf(session) : null, guestAccess });
  } catch (error) {
    Logger.error('session lookup failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const signOut = async (req: Request, res: Response) => {
  clearCookie(res, SESSION_COOKIE);
  try {
    const session = await sessionFromRequest(req);
    if (session) await endSessions(session.googleSub);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('sign-out failed:', error);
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
