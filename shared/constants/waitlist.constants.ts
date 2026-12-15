import { WaitlistIntent } from '../types/waitlist.types';

export const WAITLIST_INTENTS: readonly WaitlistIntent[] = Object.values(WaitlistIntent);
export const WAITLIST_INTENT_LABELS: Record<WaitlistIntent, string> = {
  [WaitlistIntent.Hiring]: 'Someone I’m hiring',
  [WaitlistIntent.Tenant]: 'A tenant',
  [WaitlistIntent.Deal]: 'A business deal',
  [WaitlistIntent.Other]: 'Something else',
};
export const WAITLIST_INTENT_NOTE_MAX = 200;

export const WAITLIST_JOIN_STATUS = {
  joined: 'joined',
  already: 'already',
  member: 'member',
} as const;
