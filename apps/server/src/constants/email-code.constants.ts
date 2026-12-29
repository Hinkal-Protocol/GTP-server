import { CHAT_COPY } from '@gtp/shared';
import { MILLISECONDS_PER_DAY, MILLISECONDS_PER_HOUR, MILLISECONDS_PER_MINUTE } from './time.constants';

export const EMAIL_CODE_TTL_MS = 10 * MILLISECONDS_PER_MINUTE;
export const EMAIL_CODE_RESEND_MS = MILLISECONDS_PER_MINUTE;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;

export const EMAIL_CODE_SEND_LIMIT = 5;
export const EMAIL_CODE_SEND_WINDOW_MS = MILLISECONDS_PER_HOUR;
export const EMAIL_CODE_ADDRESS_LIMIT = 20;
export const EMAIL_CODE_TRACKED_ADDRESSES = 10_000;

export const VERIFIED_EMAIL_MAX_AGE_MS = MILLISECONDS_PER_DAY;
export const VERIFIED_EMAIL_SEPARATOR = '|';

export const EMAIL_CODE_ERRORS = {
  badEmail: 'That email doesn’t look right.',
  unsupportedEmail: CHAT_COPY.unsupportedEmail,
  badCode: 'Enter the 6-digit code from the email.',
  cooldown: 'A code is on its way. You can ask for a new one in a moment.',
  tooMany: 'Too many codes sent to this email. Try again later.',
  sendFailed: 'We couldn’t send the code. Try again.',
  wrong: 'That code isn’t right. Check the email and try again.',
  expired: 'This code has expired. Send a new one.',
  missing: 'No code is waiting for this email. Send a new one.',
  locked: 'Too many wrong tries. Send a new code.',
  unverified: 'Confirm your email before sending.',
} as const;
