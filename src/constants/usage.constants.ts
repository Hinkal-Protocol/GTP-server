import { MILLISECONDS_PER_DAY, MILLISECONDS_PER_HOUR } from './time.constants';

export const IP_PAYER_PREFIX = 'ip:';
export const IPV6_GROUPS = 8;
export const IPV6_NETWORK_GROUPS = 4;
export const IPV6_SPECIAL_GROUPS = 5;
export const IP_USAGE_WINDOW_MS = MILLISECONDS_PER_DAY;
export const IP_USAGE_BUCKET_MS = MILLISECONDS_PER_HOUR;
export const USAGE_WRITE_RETRIES = 5;

export const FREE_GRANT_USD = 6;
export const ANON_IP_USD_PER_DAY = 0.5;
export const CHECK_RESERVE_USD = 2;

export const USAGE_ERRORS = {
  exhausted: 'You’ve used all your GTP usage. See plans to upgrade.',
  ipLimit: 'You’ve reached today’s limit for chatting without an account. Sign in to keep going.',
  askerOutOfUsage:
    'This check can’t run right now because the person who asked has run out of usage. We’ve let them know, so please try again later.',
  exhaustedCall: 'No usage left for this call.',
} as const;

export const OVERDRAFT_FEATURES = ['policy', 'select', 'extract', 'memo', 'memory_prior'];

export const USAGE_NOTICE_EVERY_MS = MILLISECONDS_PER_DAY;
