import { Request, Response } from 'express';
import { ACCOUNT_HEADER, MAX_SIGNED_IN_ACCOUNTS } from '@gtp/shared';
import { SESSION_COOKIE, SESSION_COOKIE_MAX_AGE_MS } from '@/constants';
import { clearCookie, setCookie } from '@/functions/http';
import type { SessionEntry } from '@/types';
import { sessionCookieValue, sessionEntriesOf, sessionEntry } from './google-auth';

export const sessionEntriesFrom = (req: Request): SessionEntry[] =>
  sessionEntriesOf(req.signedCookies?.[SESSION_COOKIE]);

// Read from `headers`, not `req.get`, so it also works on the raw request of a WebSocket upgrade.
export const chosenAccountOf = (req: Pick<Request, 'headers'>): string => {
  const chosen = req.headers[ACCOUNT_HEADER];
  return typeof chosen === 'string' ? chosen.trim() : '';
};

export const activeEntryOf = (
  req: Request,
  entries: SessionEntry[] = sessionEntriesFrom(req),
): SessionEntry | undefined => {
  const chosen = chosenAccountOf(req);
  return chosen ? entries.find(({ googleSub }) => googleSub === chosen) : entries[0];
};

export const hasRoomFor = (req: Request, googleSub: string): boolean => {
  const others = sessionEntriesFrom(req).filter((entry) => entry.googleSub !== googleSub);
  return others.length < MAX_SIGNED_IN_ACCOUNTS;
};

const writeSessions = (res: Response, entries: SessionEntry[]): void => {
  if (entries.length) setCookie(res, SESSION_COOKIE, sessionCookieValue(entries), SESSION_COOKIE_MAX_AGE_MS, true);
  else clearCookie(res, SESSION_COOKIE);
};

export const addSession = (req: Request, res: Response, googleSub: string): void => {
  const others = sessionEntriesFrom(req).filter((entry) => entry.googleSub !== googleSub);
  writeSessions(res, [sessionEntry(googleSub), ...others].slice(0, MAX_SIGNED_IN_ACCOUNTS));
};

export const removeSession = (req: Request, res: Response, googleSub: string): void => {
  writeSessions(
    res,
    sessionEntriesFrom(req).filter((entry) => entry.googleSub !== googleSub),
  );
};

export const removeAllSessions = (res: Response): void => clearCookie(res, SESSION_COOKIE);
