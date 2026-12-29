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

export const PLAN_USAGE_SHARE = { personal: 0.85, pro: 0.9, team: 0.95 } as const;

export const PAYG_LOOKUP_KEY = 'gtp_payg_usage';
export const PAYG_METER_EVENT = 'gtp_payg_usage';
export const PAYG_USAGE_SHARE = 0.8;
export const PAYG_MARKUP = 1 / PAYG_USAGE_SHARE;
// Usage past every wallet is owed at this rate whatever the plan, and each wallet pays it at its own rate
export const OVER_USD_RATE = 1 / PAYG_USAGE_SHARE;
export const INCLUDED_USAGE_WALLETS: UsageWallet[] = ['monthly', 'gifted', 'free'];
export const USAGE_WALLETS: UsageWallet[] = [...INCLUDED_USAGE_WALLETS, 'payg'];
export const PAYG_METER_DECIMALS = 6;
export const PAYG_CANCELING = 'canceling';
// Stripe counts meter events a minute or two late, and a final invoice made sooner misses them
export const PAYG_END_DELAY_SECONDS = PAYG_END_DELAY_MINUTES * 60;
export const STRIPE_METER_EVENT_SENT = /already exists with identifier/;
export const CENTS_PER_USD = 100;

export const STRIPE_LIST_MAX = 100;
export const STRIPE_AUTO_PAGING_MAX = 10_000;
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

export const PLAN_SWITCH_CLAIM_MS = 5 * 60 * 1000;
export const PLAN_SWITCH_POLL_MS = 500;
export const PLAN_SWITCH_POLL_TRIES = 40;
export const PLAN_SWITCH_PRICE_SLACK_USD = 1;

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
  noPlan: 'There’s no plan to cancel.',
  planNotResumable: 'This plan has already ended. Choose a plan to start again.',
  noPlanToSwitch: 'There’s no plan to switch from yet.',
  samePlan: 'You’re already on that plan.',
  teamPlanSwitch: 'The Team plan is bought separately, from its own checkout.',
  switchAlreadyScheduled: 'That switch is already set for the end of this month. To undo it, open Manage plan.',
  switchWhilePlanEnds: 'Your plan is set to end, so it can’t be switched.',
  switchWhileRenewalDue:
    'Your plan’s renewal isn’t paid yet, so it can’t be switched. If it renewed in the last hour, try again soon. Otherwise, pay it from Manage plan.',
  switchPriceRose: 'The price went up because more usage was spent. Check the new price and confirm again.',
  switchInProgress: 'Your plan is already being switched. Try again in a moment.',
} as const;
