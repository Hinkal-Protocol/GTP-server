import {
  IS_PRODUCTION,
  type PaidPlan,
  PAYG_END_DELAY_MINUTES,
  PAYG_MAX_LIMIT_USD,
  PAYG_MIN_LIMIT_USD,
} from '@gtp/shared';
import type { UsageWallet } from '@/types';
import { BASE_URL } from './app.constants';

export const STRIPE_LOOKUP_KEYS: Record<PaidPlan, string> = {
  personal: 'gtp_personal_monthly',
  pro: 'gtp_pro_monthly',
  team: 'gtp_team_monthly',
};

export const PLAN_USAGE_SHARE = { personal: 0.4, pro: 0.5, team: 0.6 } as const;

export const PAYG_LOOKUP_KEY = 'gtp_payg_usage';
export const PAYG_METER_EVENT = 'gtp_payg_usage';
export const PAYG_MARKUP = 2.5;
// Usage past every wallet is owed at this rate whatever the plan, and each wallet pays it at its own rate
export const OVER_USD_RATE = 2.5;
export const INCLUDED_USAGE_WALLETS: UsageWallet[] = ['carried', 'monthly', 'gifted', 'free'];
export const USAGE_WALLETS: UsageWallet[] = [...INCLUDED_USAGE_WALLETS, 'payg'];
export const PAYG_METER_DECIMALS = 6;
export const PAYG_CANCELING = 'canceling';
// Stripe counts meter events a minute or two late, and a final invoice made sooner misses them
export const PAYG_END_DELAY_SECONDS = PAYG_END_DELAY_MINUTES * 60;
export const STRIPE_METER_EVENT_SENT = /already exists with identifier/;
export const CENTS_PER_USD = 100;

export const BILLING_INVOICES_SHOWN = 12;
export const STRIPE_LIST_MAX = 100;
export const UNPAID_INVOICE_STATUSES = ['draft', 'open', 'uncollectible'] as const;

export const STRIPE_WEBHOOK_PATH = `${BASE_URL.replace(/\/$/, '')}/billing/webhook`;

export const STRIPE_SUBSCRIPTION_STATUS = {
  active: 'active',
  pastDue: 'past_due',
  unpaid: 'unpaid',
  canceled: 'canceled',
  incompleteExpired: 'incomplete_expired',
} as const;

export const ENDED_SUBSCRIPTION_STATUSES: string[] = [
  STRIPE_SUBSCRIPTION_STATUS.canceled,
  STRIPE_SUBSCRIPTION_STATUS.incompleteExpired,
];

export const OVERDUE_SUBSCRIPTION_STATUSES: (string | null)[] = [
  STRIPE_SUBSCRIPTION_STATUS.pastDue,
  STRIPE_SUBSCRIPTION_STATUS.unpaid,
];

export const USAGE_GIFT_MAX_USD = 500;

export const STRIPE_LIVE_KEY_PATTERN = /^(sk|rk)_live_/;
export const BILLING_TESTERS_ONLY = !IS_PRODUCTION;

export const BILLING_ERRORS = {
  unknownKind: 'That plan doesn’t exist.',
  alreadySubscribed: 'You already have a plan. Change it from Manage plan.',
  noCustomer: 'There’s no plan to manage yet.',
  sessionNotFound: 'That checkout wasn’t found.',
  badSignature: 'Invalid Stripe signature.',
  paymentsUnavailable: 'Payments aren’t available right now. Try again later.',
  detailsUnavailable: 'Your card and invoices couldn’t be loaded. Try again later.',
  giftEmail: 'Enter a valid email.',
  giftAmount: `Enter an amount from $0.01 to $${USAGE_GIFT_MAX_USD}.`,
  testersOnly: 'Test payments are open to testers only.',
  testerInput: 'Enter a valid email and whether they can pay.',
  paygLimit: `Set a limit from $${PAYG_MIN_LIMIT_USD} to $${PAYG_MAX_LIMIT_USD.toLocaleString('en-US')}.`,
  paygOn: 'Pay as you go is already on.',
  paygOff: 'Pay as you go isn’t on.',
  paygCardNeeded: 'Add a card to turn on pay as you go.',
  teamPaygCardNeeded: 'Add a card to the team’s plan first, from Manage in Settings, Billing.',
  paygUnpaid: 'Your last pay-as-you-go bill isn’t paid yet. Pay it to keep using pay as you go.',
  noCard: 'There’s no card to remove.',
} as const;
