import { Request, Response } from 'express';
import { BLOCKED_EMAILS_MAX, type BlockedEmailBody, EMAIL_PATTERN, HttpStatus } from '@gtp/shared';
import { BLOCKED_EMAIL_ERRORS, ERROR_MESSAGES } from '@/constants';
import { undeliverableReason } from '@/functions/mail';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { BlockedEmailModel } from '@/models';
import { blockedEmailMatch, blockEmail } from '@/services/blocked-emails/blocked-emails';

export const listBlockedEmails = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const blocked = await BlockedEmailModel.find({ owner: session.googleSub }, { _id: 0, email: 1 })
      .sort({ createdAt: -1 })
      .limit(BLOCKED_EMAILS_MAX)
      .lean();
    return res.status(HttpStatus.Ok).json(blocked.map((row) => row.email));
  } catch (error) {
    Logger.error('listing blocked emails failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const setBlockedEmail = async (req: Request, res: Response) => {
  const { email, blocked } = (req.body ?? {}) as Partial<BlockedEmailBody>;
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!EMAIL_PATTERN.test(address) || typeof blocked !== 'boolean')
    return res.status(HttpStatus.BadRequest).json({ error: BLOCKED_EMAIL_ERRORS.invalid });

  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    if (!blocked) {
      await BlockedEmailModel.deleteOne(blockedEmailMatch(session.googleSub, address));
      return res.status(HttpStatus.Ok).json({ ok: true });
    }
    if (await BlockedEmailModel.exists(blockedEmailMatch(session.googleSub, address)))
      return res.status(HttpStatus.Conflict).json({ error: BLOCKED_EMAIL_ERRORS.already });
    if (await undeliverableReason(address))
      return res.status(HttpStatus.BadRequest).json({ error: BLOCKED_EMAIL_ERRORS.invalid });
    const refused = await blockEmail(session, address);
    if (refused) return res.status(HttpStatus.UnprocessableEntity).json({ error: refused });
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('blocking an email failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
