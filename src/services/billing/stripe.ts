import { DEPLOYMENT_MODE, IS_PRODUCTION } from '@gtp/shared';
import Stripe from 'stripe';
import { STRIPE_LIVE_KEY_PATTERN, STRIPE_SECRET_KEY, STRIPE_SUBSCRIPTION_STATUS } from '@/constants';

const isLiveKey = STRIPE_LIVE_KEY_PATTERN.test(STRIPE_SECRET_KEY);
if (isLiveKey !== IS_PRODUCTION) {
  throw new Error(
    `STRIPE_SECRET_KEY is a ${isLiveKey ? 'live' : 'test'} mode key, but DEPLOYMENT_MODE is ${DEPLOYMENT_MODE}`,
  );
}

export const stripe = new Stripe(STRIPE_SECRET_KEY);

const ENDED_SUBSCRIPTIONS: Stripe.Subscription.Status[] = ['canceled', 'incomplete_expired'];

// Safe to repeat: a subscription that already ended is left alone instead of failing the cancel.
export const cancelSubscription = async (subscriptionId: string): Promise<void> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (!ENDED_SUBSCRIPTIONS.includes(subscription.status)) await stripe.subscriptions.cancel(subscriptionId);
};

const releaseSchedule = async ({ schedule }: Stripe.Subscription): Promise<void> => {
  if (!schedule) return;
  await stripe.subscriptionSchedules.release(typeof schedule === 'string' ? schedule : schedule.id);
};

export const endSubscriptionAtPeriodEnd = async (subscriptionId: string): Promise<void> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (subscription.status === STRIPE_SUBSCRIPTION_STATUS.active) {
    await releaseSchedule(subscription);
    await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
  } else if (!ENDED_SUBSCRIPTIONS.includes(subscription.status)) {
    await stripe.subscriptions.cancel(subscriptionId);
  }
};

export const resumeSubscription = async (subscriptionId: string): Promise<boolean> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (subscription.status !== STRIPE_SUBSCRIPTION_STATUS.active) return false;
  await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: false });
  return true;
};
