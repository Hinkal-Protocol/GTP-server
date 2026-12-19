import { HttpStatus } from '@gtp/shared';
import type { NextFunction, Request, Response } from 'express';
import {
  CHAT_COPY_LIMIT,
  CHAT_COPY_TRACKED_CALLERS,
  CHAT_COPY_WINDOW_MS,
  EMAIL_CODE_ADDRESS_LIMIT,
  EMAIL_CODE_SEND_WINDOW_MS,
  EMAIL_CODE_TRACKED_ADDRESSES,
  ENTERPRISE_ADDRESS_LIMIT,
  ENTERPRISE_ADDRESS_WINDOW_MS,
  ENTERPRISE_ERRORS,
  ENTERPRISE_TOTAL_LIMIT,
  ENTERPRISE_TOTAL_WINDOW_MS,
  ENTERPRISE_TRACKED_ADDRESSES,
  INVITE_LIMIT,
  INVITE_TRACKED_USERS,
  INVITE_WINDOW_MS,
  QUESTION_AI_LIMIT,
  QUESTION_AI_TRACKED_CALLERS,
  QUESTION_AI_WINDOW_MS,
  QUESTION_ERRORS,
  UTM_VISIT_LIMIT,
  UTM_VISIT_TRACKED_ADDRESSES,
  UTM_VISIT_WINDOW_MS,
  WAITLIST_LIMIT,
  WAITLIST_TRACKED_ADDRESSES,
  WAITLIST_WINDOW_MS,
} from '@/constants';
import { sessionFromRequest } from './requireSession';

export const rejectOverCap = (res: Response, message: string) =>
  res.status(HttpStatus.TooManyRequests).json({ error: message });

const addressOf = (req: Request): string => req.ip ?? '';

const keyedCap = (limit: number, windowMs: number, tracked: number) => {
  const recent = new Map<string, number[]>();
  return (key: string): boolean => {
    const now = Date.now();
    const times = (recent.get(key) ?? []).filter((time) => now - time < windowMs);
    if (times.length >= limit) return true;
    recent.set(key, [...times, now]);
    if (recent.size > tracked) recent.delete(recent.keys().next().value ?? '');
    return false;
  };
};

const addressCap = (limit: number, windowMs: number, tracked: number) => {
  const reached = keyedCap(limit, windowMs, tracked);
  return (req: Request): boolean => reached(addressOf(req));
};

export const inviteCapReached = keyedCap(INVITE_LIMIT, INVITE_WINDOW_MS, INVITE_TRACKED_USERS);

export const waitlistCapReached = addressCap(WAITLIST_LIMIT, WAITLIST_WINDOW_MS, WAITLIST_TRACKED_ADDRESSES);

export const utmVisitCapReached = addressCap(UTM_VISIT_LIMIT, UTM_VISIT_WINDOW_MS, UTM_VISIT_TRACKED_ADDRESSES);

export const emailCodeCapReached = addressCap(
  EMAIL_CODE_ADDRESS_LIMIT,
  EMAIL_CODE_SEND_WINDOW_MS,
  EMAIL_CODE_TRACKED_ADDRESSES,
);

const enterpriseAddressCapReached = addressCap(
  ENTERPRISE_ADDRESS_LIMIT,
  ENTERPRISE_ADDRESS_WINDOW_MS,
  ENTERPRISE_TRACKED_ADDRESSES,
);

const enterpriseTotalCapReached = keyedCap(ENTERPRISE_TOTAL_LIMIT, ENTERPRISE_TOTAL_WINDOW_MS, 1);

// The total cap guards the shared Brevo quota against callers rotating addresses
export const rejectOverEnterpriseCap = (req: Request, res: Response, next: NextFunction): void => {
  if (enterpriseAddressCapReached(req) || enterpriseTotalCapReached('all'))
    rejectOverCap(res, ENTERPRISE_ERRORS.tooMany);
  else next();
};

const questionAiCapReached = keyedCap(QUESTION_AI_LIMIT, QUESTION_AI_WINDOW_MS, QUESTION_AI_TRACKED_CALLERS);

export const rejectOverQuestionCap = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const session = await sessionFromRequest(req);
  const caller = session ? `account:${session.googleSub}` : `address:${addressOf(req)}`;
  if (questionAiCapReached(caller)) rejectOverCap(res, QUESTION_ERRORS.tooMany);
  else next();
};

const chatCopyCapReached = keyedCap(CHAT_COPY_LIMIT, CHAT_COPY_WINDOW_MS, CHAT_COPY_TRACKED_CALLERS);

export const rejectOverChatCopyCap = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const session = await sessionFromRequest(req);
  const caller = session ? `account:${session.googleSub}` : `address:${addressOf(req)}`;
  if (chatCopyCapReached(caller)) rejectOverCap(res, QUESTION_ERRORS.tooMany);
  else next();
};
