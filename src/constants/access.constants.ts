import { DEPLOYMENT_MODE, DEPLOYMENT_MODES } from '@gtp/shared';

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

export const ACCESS_ERRORS = {
  adminSessionInvalid: 'Your admin session has ended. Sign in to the admin panel again.',
  invalidEmail: 'That email doesn’t look right.',
} as const;
