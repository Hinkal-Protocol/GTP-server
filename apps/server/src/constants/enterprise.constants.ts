import { MILLISECONDS_PER_DAY, MILLISECONDS_PER_HOUR } from './time.constants';

export const ENTERPRISE_REQUEST_TO = 'contact@askgtp.com';

export const ENTERPRISE_NOT_GIVEN = 'Not given';

export const ENTERPRISE_ADDRESS_LIMIT = 3;
export const ENTERPRISE_ADDRESS_WINDOW_MS = MILLISECONDS_PER_HOUR;
export const ENTERPRISE_TRACKED_ADDRESSES = 10_000;
export const ENTERPRISE_TOTAL_LIMIT = 50;
export const ENTERPRISE_TOTAL_WINDOW_MS = MILLISECONDS_PER_DAY;

export const ENTERPRISE_ERRORS = {
  invalid: 'Some answers are missing. Check the form and try again.',
  tooMany: 'Too many requests right now. Try again later or email contact@askgtp.com.',
} as const;
