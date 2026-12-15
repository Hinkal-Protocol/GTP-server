import { Request, Response } from 'express';
import {
  EMAIL_PATTERN,
  HttpStatus,
  WAITLIST_INTENT_NOTE_MAX,
  WAITLIST_INTENTS,
  WAITLIST_JOIN_STATUS,
  WaitlistIntent,
  type WaitlistIntentBody,
  type WaitlistJoinResponse,
} from '@gtp/shared';
import { ACCESS_ERRORS, ERROR_MESSAGES } from '@/constants';
import { undeliverableReason } from '@/functions/mail';
import { Logger } from '@/functions/utils';
import { rejectOverCap, waitlistCapReached } from '@/middlewares/rateLimit';
import { WaitlistModel } from '@/models';
import { emailHasAccess } from '@/services/access/access';

export const joinWaitlist = async (req: Request, res: Response) => {
  const { email } = (req.body ?? {}) as { email?: unknown };
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!EMAIL_PATTERN.test(address))
    return res.status(HttpStatus.BadRequest).json({ error: ACCESS_ERRORS.invalidEmail });
  if (waitlistCapReached(req)) return rejectOverCap(res, ACCESS_ERRORS.waitlistTooMany);

  try {
    if (await emailHasAccess(address))
      return res.status(HttpStatus.Ok).json({ status: WAITLIST_JOIN_STATUS.member } satisfies WaitlistJoinResponse);
    const unreachable = await undeliverableReason(address);
    if (unreachable) return res.status(HttpStatus.BadRequest).json({ error: unreachable });
    const { upsertedCount } = await WaitlistModel.updateOne(
      { email: address },
      { $setOnInsert: { email: address } },
      { upsert: true },
    );
    const status = upsertedCount > 0 ? WAITLIST_JOIN_STATUS.joined : WAITLIST_JOIN_STATUS.already;
    return res.status(HttpStatus.Ok).json({ status } satisfies WaitlistJoinResponse);
  } catch (error) {
    Logger.error('joining the waitlist failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const isWaitlistIntent = (value: unknown): value is WaitlistIntent =>
  WAITLIST_INTENTS.some((intent) => intent === value);

export const saveWaitlistIntent = async (req: Request, res: Response) => {
  const { email, intent, note } = (req.body ?? {}) as Partial<Record<keyof WaitlistIntentBody, unknown>>;
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!EMAIL_PATTERN.test(address))
    return res.status(HttpStatus.BadRequest).json({ error: ACCESS_ERRORS.invalidEmail });
  if (!isWaitlistIntent(intent)) return res.status(HttpStatus.BadRequest).json({ error: ACCESS_ERRORS.invalidIntent });
  const intentNote =
    intent === WaitlistIntent.Other && typeof note === 'string' ? note.trim().slice(0, WAITLIST_INTENT_NOTE_MAX) : '';

  try {
    await WaitlistModel.updateOne({ email: address }, { $set: { intent, intentNote } });
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch (error) {
    Logger.error('saving a waitlist intent failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const listWaitlist = async (_req: Request, res: Response) => {
  try {
    const entries = await WaitlistModel.find(
      {},
      { _id: 0, email: 1, createdAt: 1, invitedAt: 1, intent: 1, intentNote: 1 },
    )
      .sort({ createdAt: -1 })
      .lean();
    return res.status(HttpStatus.Ok).json({ entries });
  } catch (error) {
    Logger.error('listing the waitlist failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
