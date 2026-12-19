import { Request, Response } from 'express';
import { EMAIL_PATTERN, HttpStatus } from '@gtp/shared';
import { ACCESS_ERRORS, ERROR_MESSAGES } from '@/constants';
import { joinUrl } from '@/functions/http';
import { undeliverableReason } from '@/functions/mail';
import { Logger, nameFromEmail } from '@/functions/utils';
import { inviteCapReached, rejectOverCap } from '@/middlewares/rateLimit';
import { requireSession } from '@/middlewares/requireSession';
import { AccessInviteModel, WaitlistModel } from '@/models';
import { consumeInvite, emailHasAccess, holdInvite, inviterOfToken } from '@/services/access/access';
import { accountPictureOf } from '@/services/auth/account-picture';
import { sendAccessInviteEmail } from '@/services/access/notifications';
import { hashInviteToken, newInviteToken } from '@/services/requests/invite';
import type { AccessInviter } from '@/types';

const newAccessInvite = async (createdBy: string | null): Promise<string> => {
  const token = newInviteToken();
  await AccessInviteModel.create({ token: hashInviteToken(token), createdBy });
  return joinUrl(token);
};

const respondWithInvite = async (
  req: Request,
  res: Response,
  createdBy: string | null,
  inviter: AccessInviter | null,
) => {
  const { email } = (req.body ?? {}) as { email?: unknown };
  const to = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (to && !EMAIL_PATTERN.test(to))
    return res.status(HttpStatus.BadRequest).json({ error: ACCESS_ERRORS.invalidEmail });
  if (to && to === inviter?.email.toLowerCase())
    return res.status(HttpStatus.BadRequest).json({ error: ACCESS_ERRORS.selfInvite });
  if (to && (await emailHasAccess(to)))
    return res.status(HttpStatus.Conflict).json({ error: ACCESS_ERRORS.alreadyHasAccess });
  const unreachable = to ? await undeliverableReason(to) : null;
  if (unreachable) return res.status(HttpStatus.BadRequest).json({ error: unreachable });

  const url = await newAccessInvite(createdBy);
  if (to) {
    try {
      await sendAccessInviteEmail(to, url, inviter);
    } catch (error) {
      Logger.error('access invite email failed:', error);
      return res.status(HttpStatus.BadGateway).json({ error: ACCESS_ERRORS.emailFailed });
    }
    await WaitlistModel.updateOne({ email: to }, { $set: { invitedAt: new Date() } });
  }

  return res.status(HttpStatus.Created).json({ url });
};

export const createAccessInvite = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    if (inviteCapReached(session.googleSub)) return rejectOverCap(res, ACCESS_ERRORS.invitesTooMany);

    return await respondWithInvite(req, res, session.googleSub, {
      name: session.displayName || nameFromEmail(session.email),
      email: session.email,
      picture: await accountPictureOf({ googleSub: session.googleSub }),
    });
  } catch (error) {
    Logger.error('creating an access invite failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const createAdminAccessInvite = async (req: Request, res: Response) => {
  try {
    return await respondWithInvite(req, res, null, null);
  } catch (error) {
    Logger.error('creating an admin access invite failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const openAccessInvite = async (req: Request, res: Response) => {
  try {
    const token = String(req.body?.token);
    if (!(await holdInvite(req, res, token)))
      return res
        .status(HttpStatus.NotFound)
        .json({ error: ACCESS_ERRORS.invalidLink, inviter: await inviterOfToken(token) });

    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('opening an access invite failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const redeemAccessInvite = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;
    if (session.accessGrantedAt) return res.status(HttpStatus.Ok).json({ ok: true });

    const granted =
      (await emailHasAccess(session.email)) ||
      (await consumeInvite(String(req.body?.token), {
        usedBy: session.googleSub,
        usedByEmail: session.email,
      }));
    if (!granted)
      return res
        .status(HttpStatus.NotFound)
        .json({ error: ACCESS_ERRORS.invalidLink, inviter: await inviterOfToken(String(req.body?.token)) });

    session.accessGrantedAt = new Date();
    await session.save();

    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('redeeming an access invite failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
