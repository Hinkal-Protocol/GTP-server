import { API_ERROR_CODES, type PaidPlan, PLAN_NAMES, PLAN_PRICE_USD, type PlanSwitchQuote, sleep } from '@gtp/shared';
import { trusted } from 'mongoose';
import type Stripe from 'stripe';
import {
  BILLING_ERRORS,
  CENTS_PER_USD,
  CHECK_RESERVE_USD,
  PLAN_SWITCH_CLAIM_MS,
  PLAN_SWITCH_POLL_MS,
  PLAN_SWITCH_POLL_TRIES,
  PLAN_SWITCH_PRICE_SLACK_USD,
  STRIPE_SUBSCRIPTION_STATUS,
} from '@/constants';
import { billingSettingsUrl } from '@/functions/http';
import { sendEmail } from '@/functions/mail';
import { Logger } from '@/functions/utils';
import { lookupHash } from '@/functions/crypto/encryption';
import { UsageBalanceModel } from '@/models';
import { peekBalance } from '@/services/usage/balances';
import { canStartScheduledPlan, isTeamPayer, monthlyRoom, planUsable } from '@/services/usage/spend';
import type { UsageBalanceDocument } from '@/types';
import { scheduledPlanOf, syncSubscription } from './fulfill';
import { isPaidPlan, priceIdOf } from './prices';
import { stripe } from './stripe';

interface PlanMove {
  payUrl: string | null;
  chargedUsd: number;
}

interface PlanSwitchRefusal {
  error: string;
  code?: string;
}

const NOTHING_CHARGED: PlanMove = { payUrl: null, chargedUsd: 0 };

const idOf = (value: string | { id: string } | null | undefined): string | null =>
  typeof value === 'string' ? value : (value?.id ?? null);

const usdOfCents = (cents: number): number => cents / CENTS_PER_USD;

const creditUsdOf = (balance: UsageBalanceDocument, now: Date): number => {
  const { plan, monthlyUsd } = balance;
  if (!isPaidPlan(plan) || !planUsable(balance, now) || monthlyUsd <= 0) return 0;
  const unused = monthlyRoom(balance, now) / monthlyUsd;
  return Math.round(PLAN_PRICE_USD[plan] * unused * CENTS_PER_USD) / CENTS_PER_USD;
};

const planSwitchQuoteOf = (balance: UsageBalanceDocument, plan: PaidPlan, now: Date): PlanSwitchQuote | null => {
  const from = balance.plan;
  if (!isPaidPlan(from) || !balance.subscriptionId || from === plan) return null;
  const upgrade = PLAN_PRICE_USD[plan] > PLAN_PRICE_USD[from];
  // After a failed early start, what's left can be too little for a check, so the switch can still be paid for today
  const spentAtUsd = balance.earlyStartTried ? CHECK_RESERVE_USD : 0;
  const startsNow = upgrade || (planUsable(balance, now) && monthlyRoom(balance, now) <= spentAtUsd);
  const creditUsd = startsNow ? creditUsdOf(balance, now) : 0;
  return {
    from,
    plan,
    upgrade,
    priceUsd: PLAN_PRICE_USD[plan],
    creditUsd,
    chargeUsd: startsNow ? Math.round((PLAN_PRICE_USD[plan] - creditUsd) * CENTS_PER_USD) / CENTS_PER_USD : 0,
    startsNow,
    startsAt: startsNow ? null : (balance.periodEnd?.toISOString() ?? null),
  };
};

export const planSwitchOf = (
  balance: UsageBalanceDocument,
  plan: PaidPlan,
  now: Date,
): { quote: PlanSwitchQuote; subscriptionId: string } | PlanSwitchRefusal => {
  const { subscriptionId, periodEnd } = balance;
  const quote = planSwitchQuoteOf(balance, plan, now);
  if (!quote || !subscriptionId) {
    return { error: balance.plan === plan ? BILLING_ERRORS.samePlan : BILLING_ERRORS.noPlanToSwitch };
  }
  if (balance.cancelsAt) return { error: BILLING_ERRORS.switchWhilePlanEnds };
  // A month only moves on once its renewal is paid
  if (periodEnd && now >= periodEnd) return { error: BILLING_ERRORS.switchWhileRenewalDue };
  if (!quote.startsNow && balance.scheduledPlan === plan) return { error: BILLING_ERRORS.switchAlreadyScheduled };
  return { quote, subscriptionId };
};

export const canSwitchPlan = (payer: string, plan: PaidPlan): boolean => !isTeamPayer(payer) && plan !== 'team';

export const claimPlanSwitch = async (payer: string): Promise<Date | null> => {
  const now = new Date();
  const until = new Date(now.getTime() + PLAN_SWITCH_CLAIM_MS);
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), switchClaimedUntil: trusted({ $not: { $gt: now } }) },
    { $set: { switchClaimedUntil: until } },
  );
  return modifiedCount ? until : null;
};

export const releasePlanSwitch = async (payer: string, until: Date): Promise<void> => {
  try {
    await UsageBalanceModel.updateOne(
      { payerHash: lookupHash(payer), switchClaimedUntil: until },
      { $set: { switchClaimedUntil: null } },
    );
  } catch (error) {
    Logger.error('releasing a plan switch failed:', error);
  }
};

const switchRunning = ({ switchClaimedUntil }: UsageBalanceDocument, now: Date): boolean =>
  switchClaimedUntil !== null && switchClaimedUntil > now;

const waitForPlanSwitch = async (payer: string, tries = PLAN_SWITCH_POLL_TRIES): Promise<boolean> => {
  if (tries <= 0) return false;
  await sleep(PLAN_SWITCH_POLL_MS);
  if (!switchRunning(await peekBalance(payer), new Date())) return true;
  return waitForPlanSwitch(payer, tries - 1);
};

// Null when Stripe already has the subscription on that plan, so nothing is charged or credited again
const movePlanNow = async (
  subscription: Stripe.Subscription,
  plan: PaidPlan,
  creditUsd: number,
): Promise<PlanMove | null> => {
  const subscriptionId = subscription.id;
  const [item] = subscription.items.data;
  if (!item) throw new Error(`Subscription ${subscriptionId} has no item`);
  const price = await priceIdOf(plan);
  if (item.price.id === price) {
    await syncSubscription(subscriptionId);
    return null;
  }
  const creditCents = Math.round(creditUsd * CENTS_PER_USD);
  const product = idOf(item.price.product);
  const updated = await stripe.subscriptions.update(subscriptionId, {
    items: [{ id: item.id, price }],
    billing_cycle_anchor: { type: 'now' },
    proration_behavior: 'none',
    payment_behavior: 'pending_if_incomplete',
    ...(creditCents > 0 &&
      product && {
        add_invoice_items: [
          { price_data: { currency: item.price.currency, product, unit_amount: -creditCents }, quantity: 1 },
        ],
      }),
    expand: ['latest_invoice'],
  });
  const invoice = typeof updated.latest_invoice === 'object' ? updated.latest_invoice : null;
  if (updated.pending_update) {
    await syncSubscription(subscriptionId);
    if (!invoice?.hosted_invoice_url) throw new Error(`Subscription ${subscriptionId} has no invoice to pay`);
    return { payUrl: invoice.hosted_invoice_url, chargedUsd: 0 };
  }
  const scheduleId = idOf(updated.schedule);
  if (scheduleId) await stripe.subscriptionSchedules.release(scheduleId);
  await syncSubscription(subscriptionId);
  return { payUrl: null, chargedUsd: usdOfCents(invoice?.amount_paid ?? 0) };
};

const scheduleSwitch = async (subscription: Stripe.Subscription, plan: PaidPlan): Promise<void> => {
  const subscriptionId = subscription.id;
  const existing = idOf(subscription.schedule);
  const schedule = existing
    ? await stripe.subscriptionSchedules.retrieve(existing)
    : await stripe.subscriptionSchedules.create({ from_subscription: subscriptionId });
  const now = Date.now() / 1000;
  const current =
    schedule.phases.find((phase) => phase.start_date <= now && now < phase.end_date) ?? schedule.phases[0];
  if (!current) throw new Error(`Schedule ${schedule.id} has no current phase`);
  const { metadata } = subscription;
  await stripe.subscriptionSchedules.update(schedule.id, {
    end_behavior: 'release',
    phases: [
      {
        items: current.items.map((phaseItem) => ({ price: idOf(phaseItem.price) ?? '', quantity: phaseItem.quantity })),
        start_date: current.start_date,
        end_date: current.end_date,
        metadata,
      },
      { items: [{ price: await priceIdOf(plan), quantity: 1 }], metadata },
    ],
  });
  await syncSubscription(subscriptionId);
};

const dayOf = (date: Date): string =>
  date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });

const sendPlanStartedEmail = async (balance: UsageBalanceDocument, plan: PaidPlan, chargedUsd: number) => {
  const from = isPaidPlan(balance.plan) ? PLAN_NAMES[balance.plan] : 'plan';
  const name = PLAN_NAMES[plan];
  const planned = balance.periodEnd ? ` instead of on ${dayOf(balance.periodEnd)}` : '';
  try {
    await sendEmail(balance.payer, `Your ${name} plan has started`, {
      preheader: `Your ${from} usage ran low, so ${name} started today.`,
      title: `Your ${name} plan has started`,
      paragraphs: [
        `Your ${from} usage for this month ran low, so your switch to ${name} started today${planned}. You have ${name}’s full usage for the month.`,
        `We charged $${chargedUsd.toFixed(2)} for your first month of ${name}. It renews on this day each month.`,
      ],
      cta: { label: 'See your usage', url: billingSettingsUrl() },
    });
  } catch (error) {
    Logger.error('plan started email failed:', error);
  }
};

// True means the balance may have changed, also when another call made the switch, so callers check it again
export const startScheduledPlan = async (payer: string, needUsd = 0): Promise<boolean> => {
  const balance = await peekBalance(payer);
  const now = new Date();
  // The running switch clears scheduledPlan before it ends, so this comes before checking that field
  if (switchRunning(balance, now)) return waitForPlanSwitch(payer);
  const { scheduledPlan, subscriptionId } = balance;
  if (!isPaidPlan(scheduledPlan) || !subscriptionId || !canStartScheduledPlan(balance, now, needUsd)) return false;
  const claim = await claimPlanSwitch(payer);
  if (!claim) return waitForPlanSwitch(payer);
  try {
    // The balance can be behind Stripe, where the plan may already be cancelled or the switch removed
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    if (subscription.cancel_at || (await scheduledPlanOf(subscription)) !== scheduledPlan) {
      await syncSubscription(subscriptionId);
      return false;
    }
    const { modifiedCount } = await UsageBalanceModel.updateOne(
      { payerHash: lookupHash(payer), scheduledPlan, earlyStartTried: trusted({ $ne: true }) },
      { $set: { scheduledPlan: null, earlyStartTried: true }, $inc: { revision: 1 } },
    );
    if (!modifiedCount) return false;
    const move = await movePlanNow(subscription, scheduledPlan, creditUsdOf(balance, now));
    if (!move) return true;
    if (move.payUrl) return false;
    await sendPlanStartedEmail(balance, scheduledPlan, move.chargedUsd);
    return true;
  } catch (error) {
    Logger.error('starting the next plan early failed:', error);
    await syncSubscription(subscriptionId).catch((syncError: unknown) =>
      Logger.error('syncing the plan after a failed early start failed:', syncError),
    );
    return false;
  } finally {
    await releasePlanSwitch(payer, claim);
  }
};

export const switchPlan = async (
  payer: string,
  plan: PaidPlan,
  confirmedUsd: number,
): Promise<PlanMove | PlanSwitchRefusal> => {
  const balance = await peekBalance(payer);
  const found = planSwitchOf(balance, plan, new Date());
  if ('error' in found) return found;
  const { quote, subscriptionId } = found;
  if (quote.chargeUsd - confirmedUsd > PLAN_SWITCH_PRICE_SLACK_USD) {
    return { error: BILLING_ERRORS.switchPriceRose, code: API_ERROR_CODES.switchPriceRose };
  }
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (subscription.cancel_at) {
    await syncSubscription(subscriptionId);
    return { error: BILLING_ERRORS.switchWhilePlanEnds };
  }
  // A pending update is an earlier switch waiting for its payment, which this one replaces
  if (subscription.status !== STRIPE_SUBSCRIPTION_STATUS.active && !subscription.pending_update) {
    await syncSubscription(subscriptionId);
    return { error: BILLING_ERRORS.switchWhileRenewalDue };
  }
  if (!quote.startsNow) {
    await scheduleSwitch(subscription, plan);
    return NOTHING_CHARGED;
  }
  // A running check keeps raising the price by cents, so a small rise still charges what was confirmed
  const creditUsd = quote.priceUsd - Math.min(quote.chargeUsd, confirmedUsd);
  if (quote.upgrade) {
    // Left from a downgrade that was paid later, it would undo this upgrade
    const scheduleId = idOf(subscription.schedule);
    if (scheduleId) await stripe.subscriptionSchedules.release(scheduleId);
    return (await movePlanNow(subscription, plan, creditUsd)) ?? NOTHING_CHARGED;
  }
  await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer) },
    { $set: { earlyStartTried: true }, $inc: { revision: 1 } },
  );
  if ((await scheduledPlanOf(subscription)) !== plan) await scheduleSwitch(subscription, plan);
  const move = await movePlanNow(subscription, plan, creditUsd);
  if (move && !move.payUrl) await sendPlanStartedEmail(balance, plan, move.chargedUsd);
  return move ?? NOTHING_CHARGED;
};
