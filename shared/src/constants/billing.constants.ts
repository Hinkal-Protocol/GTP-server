export const PLAN_PRICE_USD = { personal: 29, pro: 99, team: 299 } as const;
export const PLAN_NAMES = { personal: 'Personal', pro: 'Pro', team: 'Team' } as const;

export const FREE_CHECKS = 12;
export const PLAN_CHECKS = { personal: 6, pro: 21, team: 72 } as const;

export const PAY_AS_YOU_GO = 'payg';
export const PAYG_MIN_LIMIT_USD = 10;
export const PAYG_DEFAULT_LIMIT_USD = 100;
export const PAYG_MAX_LIMIT_USD = 10_000;
export const PAYG_BILL_AT_USD = 10;
export const PAYG_END_DELAY_MINUTES = 15;

export const CARD_LOCK = {
  plan: 'plan',
  planEnding: 'planEnding',
  payg: 'payg',
  paygEnding: 'paygEnding',
  unpaid: 'unpaid',
} as const;

export const CARD_LOCK_NOTES = {
  [CARD_LOCK.plan]: 'Your plan is charged to this card. Cancel the plan to remove the card once it ends.',
  [CARD_LOCK.planEnding]:
    'Your plan is canceled but stays active until its end date shown above. You can remove the card after that.',
  [CARD_LOCK.payg]: 'Pay as you go is charged to this card. Turn it off to remove the card once its last bill is paid.',
  [CARD_LOCK.paygEnding]: `Pay as you go is off. Your last bill will be charged to this card within ${PAYG_END_DELAY_MINUTES} minutes. You can remove the card after it’s paid.`,
  [CARD_LOCK.unpaid]: 'A bill isn’t paid yet. Pay it to remove the card.',
} as const;
