import { timingSafeEqual } from 'node:crypto';
import { HttpStatus } from '@gtp/shared';
import type { Request, Response } from 'express';
import {
  BREVO_DELAYED_EVENTS,
  BREVO_DELIVERED_EVENT,
  BREVO_ERROR_EVENT,
  BREVO_UNDELIVERED_EVENTS,
  BREVO_WEBHOOK_REJECTED,
  BREVO_WEBHOOK_TOKEN,
  BREVO_WEBHOOK_TOKEN_HEADER,
  ERROR_MESSAGES,
} from '@/constants';
import { Logger } from '@/functions/utils';
import { markDelivered, markDeliveryDelayed, markUndelivered } from '@/services/requests/delivery';

interface BrevoEvent {
  event?: unknown;
  'message-id'?: unknown;
  reason?: unknown;
}

const offeredToken = (req: Request): string =>
  req.get(BREVO_WEBHOOK_TOKEN_HEADER) ?? req.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';

const fromBrevo = (req: Request): boolean => {
  const offered = Buffer.from(offeredToken(req));
  const expected = Buffer.from(BREVO_WEBHOOK_TOKEN);
  return offered.length === expected.length && timingSafeEqual(offered, expected);
};

const handle = async ({ event, 'message-id': messageId, reason }: BrevoEvent): Promise<void> => {
  if (event === BREVO_ERROR_EVENT) Logger.error('brevo could not send an email:', messageId, reason);
  if (typeof event !== 'string' || typeof messageId !== 'string') return;
  if (BREVO_UNDELIVERED_EVENTS.includes(event)) await markUndelivered(messageId);
  else if (BREVO_DELAYED_EVENTS.includes(event)) await markDeliveryDelayed(messageId);
  else if (event === BREVO_DELIVERED_EVENT) await markDelivered(messageId);
};

export const brevoEvents = async (req: Request, res: Response) => {
  if (!fromBrevo(req)) return res.status(HttpStatus.Unauthorized).json({ error: BREVO_WEBHOOK_REJECTED });

  try {
    const body: unknown = req.body ?? {};
    const events = (Array.isArray(body) ? body : [body]) as BrevoEvent[];
    for (const entry of events) await handle(entry ?? {});
    return res.status(HttpStatus.Ok).json({ received: true });
  } catch (error) {
    Logger.error('brevo event failed:', error);
    return res.status(HttpStatus.TooManyRequests).json({ error: ERROR_MESSAGES.unexpected });
  }
};
