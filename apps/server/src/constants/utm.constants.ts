import { MILLISECONDS_PER_HOUR } from './time.constants';

export const UTM_EVENT = {
  visit: 'visit',
  signIn: 'sign_in',
  questions: 'questions',
  answer: 'answer',
  paid: 'paid',
} as const;

export const UTM_EVENT_VALUES = Object.values(UTM_EVENT);

export const UTM_VISIT_LIMIT = 30;
export const UTM_VISIT_WINDOW_MS = MILLISECONDS_PER_HOUR;
export const UTM_VISIT_TRACKED_ADDRESSES = 10_000;

export const UTM_PAID_CURRENCY = 'usd';
export const UTM_VISIT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const UTM_ERRORS = {
  invalidSource: 'That link source is not valid.',
  invalidVisit: 'That visit is not known.',
  invalidRange: 'Choose a valid date range.',
  tooMany: 'Too many visits from this address. Try again later.',
} as const;
