import type { PaidPlan } from '@gtp/shared';
import { trusted } from 'mongoose';
import { OVER_USD_RATE, PAYG_CANCELING, STRIPE_SUBSCRIPTION_STATUS, USAGE_WRITE_RETRIES } from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { UsageBalanceModel } from '@/models';
import { noteUsageBack } from '@/services/requests/usage-notice';
import { balanceOf, settleUsage } from '@/services/usage/balances';
import { owedUsdOf, planGrantUsd } from '@/services/usage/spend';
import type { PaygPeriod, UsageBalanceDocument } from '@/types';

interface PlanPeriod {
  payer: string;
  plan: PaidPlan;
  start: Date;
  end: Date;
  subscriptionId: string;
  customerId: string | null;
}

interface PlanState {
  payer: string;
  status: string;
  cancelsAt: Date | null;
  scheduledPlan: PaidPlan | null;
  subscriptionId: string;
}

export const saveCustomer = async (payer: string, customerId: string): Promise<string> => {
  await balanceOf(payer);
  await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), stripeCustomerId: null },
    { $set: { stripeCustomerId: customerId }, $inc: { revision: 1 } },
  );
  return (await balanceOf(payer)).stripeCustomerId ?? customerId;
};

export const startPlanPeriod = async (period: PlanPeriod, attempt = 0): Promise<boolean> => {
  const { payer, plan, start, end, subscriptionId, customerId } = period;
  const balance = await balanceOf(payer);
  if (balance.plan && balance.subscriptionId !== subscriptionId) return false;
  if (balance.periodStart?.getTime() === start.getTime()) return true;
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), revision: balance.revision },
    {
      $set: {
        plan,
        periodStart: start,
        periodEnd: end,
        monthlyUsd: planGrantUsd(plan),
        monthlyUsedUsd: 0,
        tokensUsed: 0,
        earlyStartTried: false,
        subscriptionId,
        status: STRIPE_SUBSCRIPTION_STATUS.active,
        ...(customerId && { stripeCustomerId: customerId }),
      },
      $inc: { revision: 1 },
    },
  );
  if (modifiedCount) {
    await settleUsage(payer);
    await noteUsageBack(payer);
    return true;
  }
  if (attempt >= USAGE_WRITE_RETRIES) throw new Error(`Starting a plan month for ${payer} lost a race`);
  return startPlanPeriod(period, attempt + 1);
};

// Events of an older subscription can arrive late, so they never touch a newer one
export const updatePlan = async ({
  payer,
  status,
  cancelsAt,
  scheduledPlan,
  subscriptionId,
}: PlanState): Promise<void> => {
  await balanceOf(payer);
  await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), subscriptionId: trusted({ $in: [subscriptionId, null] }) },
    { $set: { status, cancelsAt, scheduledPlan, subscriptionId }, $inc: { revision: 1 } },
  );
  await settleUsage(payer);
};

export const endPlan = async (payer: string, subscriptionId: string): Promise<void> => {
  await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), subscriptionId },
    {
      $set: {
        plan: null,
        subscriptionId: null,
        status: STRIPE_SUBSCRIPTION_STATUS.canceled,
        cancelsAt: null,
        scheduledPlan: null,
        periodEnd: null,
        monthlyUsd: 0,
      },
      $inc: { revision: 1 },
    },
  );
};

export const giftUsage = async (payer: string, usd: number): Promise<UsageBalanceDocument> => {
  await balanceOf(payer);
  await UsageBalanceModel.updateOne({ payerHash: lookupHash(payer) }, { $inc: { giftedUsd: usd, revision: 1 } });
  await settleUsage(payer);
  await noteUsageBack(payer);
  return balanceOf(payer);
};

// Debt the included usage can't cover moves into the new month's limit, so the used bar shows it
const paygDebtOf = (balance: UsageBalanceDocument, now: Date): number =>
  Math.min(owedUsdOf(balance, now), balance.paygLimitUsd ?? 0);

export const syncPaygPeriod = async (period: PaygPeriod, attempt = 0): Promise<boolean> => {
  const { payer, subscriptionId, status, start, end } = period;
  const balance = await balanceOf(payer);
  if (balance.paygSubscriptionId && balance.paygSubscriptionId !== subscriptionId) return false;
  const newMonth =
    balance.paygSubscriptionId !== subscriptionId || balance.paygPeriodStart?.getTime() !== start.getTime();
  const debt = newMonth && status === STRIPE_SUBSCRIPTION_STATUS.active ? paygDebtOf(balance, new Date()) : 0;
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), revision: balance.revision },
    {
      $set: {
        paygSubscriptionId: subscriptionId,
        paygStatus: status,
        paygPeriodStart: start,
        paygPeriodEnd: end,
        ...(newMonth && { paygUsedUsd: debt, paygReportedUsd: 0, overUsd: balance.overUsd - debt / OVER_USD_RATE }),
      },
      $inc: { revision: 1 },
    },
  );
  if (modifiedCount) {
    await settleUsage(payer);
    await noteUsageBack(payer);
    return true;
  }
  if (attempt >= USAGE_WRITE_RETRIES) throw new Error(`Syncing pay as you go for ${payer} lost a race`);
  return syncPaygPeriod(period, attempt + 1);
};

export const endPayg = async (payer: string, subscriptionId: string): Promise<void> => {
  await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), paygSubscriptionId: subscriptionId },
    {
      $set: {
        paygSubscriptionId: null,
        paygStatus: STRIPE_SUBSCRIPTION_STATUS.canceled,
        paygPeriodStart: null,
        paygPeriodEnd: null,
      },
      $inc: { revision: 1 },
    },
  );
};

export const markPaygCanceling = async (payer: string, subscriptionId: string): Promise<void> => {
  await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), paygSubscriptionId: subscriptionId },
    { $set: { paygStatus: PAYG_CANCELING }, $inc: { revision: 1 } },
  );
};

export const setPaygLimit = async (payer: string, limitUsd: number): Promise<void> => {
  await balanceOf(payer);
  await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer) },
    { $set: { paygLimitUsd: limitUsd }, $inc: { revision: 1 } },
  );
  await settleUsage(payer);
  await noteUsageBack(payer);
};
