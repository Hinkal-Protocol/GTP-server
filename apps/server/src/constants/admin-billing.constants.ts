import { DEPLOYMENT_MODES, type DeploymentMode, IS_PRODUCTION, PAY_AS_YOU_GO } from '@gtp/shared';

export const ADMIN_DEPLOYMENTS: DeploymentMode[] = IS_PRODUCTION
  ? [DEPLOYMENT_MODES.production]
  : [DEPLOYMENT_MODES.staging, DEPLOYMENT_MODES.development];
export const OWN_DEPLOYMENT_MATCH = { deployment: { $in: ADMIN_DEPLOYMENTS } };

export const ADMIN_FREE_PLAN = 'free';
export const ADMIN_PLANS = ['personal', 'pro', 'team', PAY_AS_YOU_GO, ADMIN_FREE_PLAN] as const;

export const ADMIN_LIMIT_STATE = { ok: 'ok', near: 'near', over: 'over' } as const;
export const ADMIN_NEAR_LIMIT_PERCENT = 80;

export const ADMIN_USER_SORTS = [
  'createdAt',
  'lastActiveAt',
  'email',
  'usedPercent',
  'usedUsd',
  'costUsd',
  'paidUsd',
  'overageUsd',
] as const;
export const ADMIN_SORT_DIRECTIONS = ['asc', 'desc'] as const;

export const ADMIN_USERS_PAGE_SIZE = 50;
export const ADMIN_USERS_PAGE_MAX = 200;
export const ADMIN_WATCH_MAX = 20;
export const ADMIN_ACTIVE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const ADMIN_INVOICES_MAX = 10_000;
export const ADMIN_LATE_PAYMENT_MS = 60 * 24 * 60 * 60 * 1000; // 60 days
export const ADMIN_SNAPSHOT_CACHE_MS = 60_000; // 1 min
export const ADMIN_DAY_FORMAT = '%Y-%m-%d';

export const ADMIN_BILLING_ERRORS = {
  badRange: 'Enter a valid date range.',
  badQuery: 'That filter or sort isn’t supported.',
  userNotFound: 'That user wasn’t found.',
} as const;
