import { DEPLOYMENT_MODE, DEPLOYMENT_MODES } from '@gtp/shared';
import { MILLISECONDS_PER_DAY, MILLISECONDS_PER_HOUR } from './time.constants';

export const ACCESS_INVITE_COOKIE = 'gtp_invite_holder';
export const ACCESS_INVITE_TTL_DAYS = 2;
export const ACCESS_INVITE_MAX_AGE_MS = ACCESS_INVITE_TTL_DAYS * MILLISECONDS_PER_DAY;
export const ACCESS_INVITE_PREHEADER =
  'Ask people questions. GTP generates verified answers from the accounts they connect.';

export const BEARER_PREFIX = 'Bearer ';
const ADMIN_PANEL_ORIGIN = 'https://admin.hinkal.pro';
// The local admin panel talks to local and staging APIs, never production
export const ADMIN_PANEL_ORIGINS =
  DEPLOYMENT_MODE === DEPLOYMENT_MODES.production
    ? [ADMIN_PANEL_ORIGIN]
    : [ADMIN_PANEL_ORIGIN, 'http://localhost:7094'];
export const ADMIN_JWT_ALGORITHM = 'ES256';
// Matches the data server's admin session lifetime; rejects tokens without exp or iat.
export const ADMIN_JWT_MAX_AGE = '1h';
export const ADMIN_JWT_REQUIRED_CLAIMS = ['exp', 'iat'];
// The data server issues admin tokens for itself and GTP; only tokens naming GTP as audience are accepted here.
export const ADMIN_JWT_ISSUER = 'hinkal-data-server';
export const ADMIN_JWT_AUDIENCE = 'gtp';
export const ADMIN_ROLE = 'admin';

export const WAITLIST_LIMIT = 10;
export const WAITLIST_WINDOW_MS = MILLISECONDS_PER_HOUR;
export const WAITLIST_TRACKED_ADDRESSES = 10_000;

export const INVITE_LIMIT = 10;
export const INVITE_WINDOW_MS = MILLISECONDS_PER_HOUR;
export const INVITE_TRACKED_USERS = 10_000;

export const ACCESS_ERRORS = {
  inviteRequired: 'GTP is invite-only. Open the invitation link you received.',
  notInvited: 'This Google account doesn’t have an invite yet.',
  invalidLink: 'This invitation link is not valid, has expired, or was already used.',
  adminSessionInvalid: 'Your admin session has ended. Sign in to the admin panel again.',
  invalidEmail: 'That email doesn’t look right.',
  emailFailed: 'The invitation email didn’t send. Try again, or copy a link instead.',
  waitlistTooMany: 'Too many tries from here. Wait a little and try again.',
  invitesTooMany: 'You’ve sent a lot of invitations. Wait a little and try again.',
  selfInvite: 'You already have access. Invite someone else.',
  alreadyHasAccess: 'This person already has access to GTP.',
  invalidIntent: 'Pick one of the options.',
} as const;
