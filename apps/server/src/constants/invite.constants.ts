import { MILLISECONDS_PER_DAY } from './time.constants';

export const INVITE_TOKEN_BYTES = 32;
export const REQUEST_INVITE_TTL_DAYS = 30;
export const REQUEST_INVITE_MAX_AGE_MS = REQUEST_INVITE_TTL_DAYS * MILLISECONDS_PER_DAY;
export const INVITE_TOKENS_MAX = 20;
export const INVITE_LINK_WARNING =
  'Don’t forward this email or share its link. Anyone who opens it can get into your GTP account.';

export const INVITE_ERRORS = {
  invalidToken: 'This invite link is not valid or has expired.',
  notAccepted: 'Accept the invite before choosing which questions to answer.',
  wrongAccount: 'This invite was sent to a different email address. Sign in with that account.',
  alreadySettled: 'This request is already closed.',
} as const;
