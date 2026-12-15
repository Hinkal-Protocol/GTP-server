import { Request, Response } from 'express';
import { HttpStatus, REQUEST_STATUS } from '@gtp/shared';
import type { HydratedDocument } from 'mongoose';
import { ERROR_MESSAGES, INVITE_ERRORS, SESSION_COOKIE, SESSION_MAX_AGE_MS } from '@/constants';
import { setCookie } from '@/functions/http';
import { Logger } from '@/functions/utils';
import { requireSession, sessionFromRequest } from '@/middlewares/requireSession';
import { RequestModel } from '@/models';
import { sessionCookieValue } from '@/services/auth/google-auth';
import { inviteeAccount } from '@/services/auth/invitee-account';
import { inviteTokenFilter, isAccepted, isTerminal } from '@/services/requests/invite';
import { findRequest, isSubjectOf } from '@/services/requests/requests';
import type { AccountDocument, RequestDoc } from '@/types';

const bindSubject = async (
  found: NonNullable<RequestDoc>,
  session: HydratedDocument<AccountDocument>,
  res: Response,
) => {
  if (!isSubjectOf(session, found)) {
    return res.status(HttpStatus.Forbidden).json({ error: INVITE_ERRORS.wrongAccount });
  }
  if (found.subjectGoogleSub && found.subjectGoogleSub !== session.googleSub) {
    return res.status(HttpStatus.Forbidden).json({ error: INVITE_ERRORS.wrongAccount });
  }
  if (isTerminal(found) && !found.subjectGoogleSub) {
    return res.status(HttpStatus.Conflict).json({ error: INVITE_ERRORS.alreadySettled });
  }

  if (!session.accessGrantedAt) {
    session.accessGrantedAt = new Date();
    await session.save();
  }

  if (!isAccepted(found)) {
    found.subjectGoogleSub = session.googleSub;
    found.status = REQUEST_STATUS.accepted;
    await found.save();
  }

  return res.status(HttpStatus.Ok).json({ requestId: found.requestId, status: found.status });
};

export const acceptInvite = async (req: Request, res: Response) => {
  try {
    const token = String(req.body?.token);
    const found = await RequestModel.findOne(inviteTokenFilter(token));
    if (!found) return res.status(HttpStatus.NotFound).json({ error: INVITE_ERRORS.invalidToken });

    const session = await sessionFromRequest(req);
    if (session) return await bindSubject(found, session, res);

    const account = await inviteeAccount(found.subjectEmail);
    if (!isSubjectOf(account, found)) {
      return res.status(HttpStatus.Forbidden).json({ error: INVITE_ERRORS.wrongAccount });
    }
    setCookie(res, SESSION_COOKIE, sessionCookieValue(account.googleSub), SESSION_MAX_AGE_MS, true);
    return await bindSubject(found, account, res);
  } catch (error) {
    Logger.error('accepting an invite failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const acceptOwnRequest = async (req: Request, res: Response) => {
  try {
    const found = await findRequest(req.params.requestId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });

    const session = await requireSession(req, res);
    if (!session) return undefined;

    return bindSubject(found, session, res);
  } catch (error) {
    Logger.error('accepting own request failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
