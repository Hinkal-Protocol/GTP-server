import { MILLISECONDS_PER_DAY } from './time.constants';

export const SESSION_COOKIE = 'gtp_session';
export const SESSION_TTL_DAYS = 30;
export const SESSION_MAX_AGE_MS = SESSION_TTL_DAYS * MILLISECONDS_PER_DAY;

// Ties a Google ID token to the browser that asked for it, so a captured token cannot be replayed.
export const GOOGLE_NONCE_COOKIE = 'gtp_google_nonce';
export const GOOGLE_NONCE_BYTES = 32;

export const ROOT_PATH = '/';

export const INVITE_ACCOUNT_PREFIX = 'invite-';

export const SESSION_ENTRY_SEPARATOR = ',';
export const EXPIRED_SESSION_KEPT_DAYS = 30;
export const SESSION_COOKIE_MAX_AGE_MS = SESSION_MAX_AGE_MS + EXPIRED_SESSION_KEPT_DAYS * MILLISECONDS_PER_DAY;
