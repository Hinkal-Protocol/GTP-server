import { REQUEST_QUESTIONS_MAX } from '@gtp/shared';
import { MILLISECONDS_PER_DAY, MILLISECONDS_PER_HOUR } from './time.constants';

export const IP_PAYER_PREFIX = 'ip:';
export const IPV6_GROUPS = 8;
export const IPV6_NETWORK_GROUPS = 4;
export const IPV6_SPECIAL_GROUPS = 5;
export const IP_USAGE_WINDOW_MS = MILLISECONDS_PER_DAY;
export const IP_USAGE_BUCKET_MS = MILLISECONDS_PER_HOUR;
export const USAGE_WRITE_RETRIES = 20;
export const USAGE_RETRY_JITTER_MS = 20; // 20 ms
// Every question of a request takes its hold at once, so each may lose to all the others before it wins
export const HOLD_WRITE_RETRIES = REQUEST_QUESTIONS_MAX + USAGE_WRITE_RETRIES;
export const HOLD_RETRY_JITTER_MS = 50;

export const FREE_GRANT_USD = 50;
export const ANON_IP_USD_PER_DAY = 1;
export const CHECK_RESERVE_USD = 4;
// GTP's own cost; about $12.50 at the pay-as-you-go price
export const OVERDRAFT_MAX_USD = 10;
// A check's cost is estimated from the text extraction reads; tune these against gemini_usage
export const CHECK_CHARS_PER_TOKEN = 3.6;
export const CHECK_TOKENS_PER_FILE = 3000;
export const CHECK_PROMPT_CACHED_SHARE = 0;
export const CHECK_OUTPUT_PER_INPUT = 0.03;
export const CHECK_OTHER_CALLS_USD = 0.5;
export const CHECK_COST_FACTOR = 1.15;

export const USAGE_ERRORS = {
  exhausted: 'You’ve used all your GTP usage. See plans to upgrade.',
  ipLimit: 'You’ve reached today’s limit for chatting without an account. Sign in to keep going.',
  askerOutOfUsage:
    'This check can’t run right now because the person who asked doesn’t have enough usage left for it. We’ve let them know. You can wait for them to add more, or run it again and pay for it yourself.',
  answererOutOfUsage:
    'You don’t have enough usage left for this check. Use pay as you go or see plans to keep going, or let the person who asked pay.',
  answererTeamOutOfUsage:
    'Your team can’t pay for this check right now. Pay for it yourself, or let the person who asked pay.',
  exhaustedCall: 'No usage left for this call.',
  askerHasUsage: 'The person who asked has usage again, so you can run the check now.',
} as const;

export const OVERDRAFT_FEATURES = ['policy', 'select', 'extract', 'memo'];

export const USAGE_NOTICE_EVERY_MS = MILLISECONDS_PER_DAY;
export const CANCEL_SETTLE_MS = 10_000; // 10 s
