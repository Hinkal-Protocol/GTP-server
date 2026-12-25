import { peekBalance } from '@/services/usage/balances';
import { syncSubscription } from './fulfill';
import { endSubscriptionAtPeriodEnd, resumeSubscription } from './stripe';

export const cancelPlan = async (payer: string): Promise<boolean> => {
  const { subscriptionId } = await peekBalance(payer);
  if (!subscriptionId) return false;
  await endSubscriptionAtPeriodEnd(subscriptionId);
  await syncSubscription(subscriptionId);
  return true;
};

export const resumePlan = async (payer: string): Promise<boolean> => {
  const { subscriptionId } = await peekBalance(payer);
  if (!subscriptionId) return false;
  const resumed = await resumeSubscription(subscriptionId);
  await syncSubscription(subscriptionId);
  return resumed;
};
