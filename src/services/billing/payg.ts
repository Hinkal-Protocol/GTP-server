import { PAY_AS_YOU_GO, PAYG_BILL_AT_USD, PAYG_MAX_LIMIT_USD, PAYG_MIN_LIMIT_USD } from '@gtp/shared';
import { PAYG_CANCELING, PAYG_END_DELAY_SECONDS, STRIPE_SUBSCRIPTION_STATUS } from '@/constants';
import { Logger } from '@/functions/utils';
import { peekBalance } from '@/services/usage/balances';
import { defaultPaymentMethodOf } from './cards';
import { syncSubscription } from './fulfill';
import { endPayg, setPaygLimit } from './grants';
import { reportPaygUsage } from './meter';
import { paygPriceId } from './prices';
import { stripe } from './stripe';

export const paygLimitOf = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const limit = Math.round(value * 100) / 100;
  return limit >= PAYG_MIN_LIMIT_USD && limit <= PAYG_MAX_LIMIT_USD ? limit : null;
};

const anchorOf = (planEnd: Date | null, now: Date): number | null =>
  planEnd && planEnd > now ? Math.floor(planEnd.getTime() / 1000) : null;

const resumable = async (subscriptionId: string): Promise<boolean> => {
  const { status, cancel_at: cancelAt } = await stripe.subscriptions.retrieve(subscriptionId);
  if (status === STRIPE_SUBSCRIPTION_STATUS.canceled) return false;
  if (cancelAt) await stripe.subscriptions.update(subscriptionId, { cancel_at: '' });
  return true;
};

export const turnOnPayg = async (email: string, limitUsd: number): Promise<boolean> => {
  const balance = await peekBalance(email);
  if (balance.paygSubscriptionId) {
    if (!(await resumable(balance.paygSubscriptionId))) {
      await endPayg(email, balance.paygSubscriptionId);
      return turnOnPayg(email, limitUsd);
    }
    await setPaygLimit(email, limitUsd);
    await syncSubscription(balance.paygSubscriptionId);
    return true;
  }
  if (!balance.stripeCustomerId) return false;
  const method = await defaultPaymentMethodOf(balance.stripeCustomerId, [balance.subscriptionId]);
  if (!method) return false;
  await setPaygLimit(email, limitUsd);
  const anchor = anchorOf(balance.subscriptionId ? balance.periodEnd : null, new Date());
  const subscription = await stripe.subscriptions.create(
    {
      customer: balance.stripeCustomerId,
      items: [{ price: await paygPriceId(), billing_thresholds: { usage_gte: PAYG_BILL_AT_USD } }],
      default_payment_method: method.id,
      metadata: { payer: email, kind: PAY_AS_YOU_GO },
      billing_mode: { type: 'flexible' },
      ...(anchor && { billing_cycle_anchor: anchor, proration_behavior: 'none' }),
    },
    { idempotencyKey: `payg-${balance.stripeCustomerId}-${balance.revision}` },
  );
  await syncSubscription(subscription.id);
  return true;
};

export const turnOffPayg = async (email: string): Promise<boolean> => {
  const { paygSubscriptionId, paygStatus } = await peekBalance(email);
  if (!paygSubscriptionId) return false;
  if (paygStatus === PAYG_CANCELING) return true;
  await reportPaygUsage(email).catch((error: unknown) => Logger.error('Reporting pay-as-you-go usage failed:', error));
  await stripe.subscriptions.update(paygSubscriptionId, {
    cancel_at: Math.floor(Date.now() / 1000) + PAYG_END_DELAY_SECONDS,
  });
  await syncSubscription(paygSubscriptionId);
  return true;
};
