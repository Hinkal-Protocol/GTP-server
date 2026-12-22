import { type PaidPlan, PLAN_PRICE_USD } from '@gtp/shared';
import { trusted } from 'mongoose';
import {
  OVER_USD_RATE,
  PAYG_CANCELING,
  PLAN_USAGE_SHARE,
  STRIPE_SUBSCRIPTION_STATUS,
  USAGE_WRITE_RETRIES,
} from '@/constants';
import { UsageBalanceModel } from '@/models';
import { noteUsageBack } from '@/services/requests/usage-notice';
import { balanceOf, settleUsage } from '@/services/usage/balances';
import { owedUsdOf } from '@/services/usage/spend';
import type { CarriedUsage, PaygPeriod, UsageBalanceDocument } from '@/types';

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
  subscriptionId: string;
}

const grantOf = (plan: PaidPlan): number => Math.round(PLAN_PRICE_USD[plan] * PLAN_USAGE_SHARE[plan] * 100) / 100;

export const saveCustomer = async (payer: string, customerId: string): Promise<string> => {
  await balanceOf(payer);
  await UsageBalanceModel.updateOne(
    { payer, stripeCustomerId: null },
    { $set: { stripeCustomerId: customerId }, $inc: { revision: 1 } },
  );
  return (await balanceOf(payer)).stripeCustomerId ?? customerId;
};

const carriedFrom = (balance: UsageBalanceDocument, start: Date): CarriedUsage => {
  const switched = balance.plan && balance.periodEnd && start < balance.periodEnd;
  const left = switched
    ? Math.max(0, balance.monthlyUsd - balance.monthlyUsedUsd) +
      Math.max(0, balance.carriedUsd - balance.carriedUsedUsd)
    : 0;
  return { carriedPlan: left > 0 ? balance.plan : null, carriedUsd: left, carriedUsedUsd: 0 };
};

export const startPlanPeriod = async (period: PlanPeriod, attempt = 0): Promise<void> => {
  const { payer, plan, start, end, subscriptionId, customerId } = period;
  const balance = await balanceOf(payer);
  if (balance.periodStart?.getTime() === start.getTime()) return;
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    { payer, revision: balance.revision },
    {
      $set: {
        plan,
        periodStart: start,
        periodEnd: end,
        monthlyUsd: grantOf(plan),
        monthlyUsedUsd: 0,
        ...carriedFrom(balance, start),
        tokensUsed: 0,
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
    return;
  }
  if (attempt >= USAGE_WRITE_RETRIES) throw new Error(`Starting a plan month for ${payer} lost a race`);
  await startPlanPeriod(period, attempt + 1);
};

// Events of an older subscription can arrive late, so they never touch a newer one
export const updatePlan = async ({ payer, status, cancelsAt, subscriptionId }: PlanState): Promise<void> => {
  await balanceOf(payer);
  await UsageBalanceModel.updateOne(
    { payer, subscriptionId: trusted({ $in: [subscriptionId, null] }) },
    { $set: { status, cancelsAt, subscriptionId }, $inc: { revision: 1 } },
  );
  await settleUsage(payer);
};

export const endPlan = async (payer: string, subscriptionId: string): Promise<void> => {
  await UsageBalanceModel.updateOne(
    { payer, subscriptionId },
    {
      $set: {
        plan: null,
        subscriptionId: null,
        status: STRIPE_SUBSCRIPTION_STATUS.canceled,
        cancelsAt: null,
        periodEnd: null,
        monthlyUsd: 0,
        carriedPlan: null,
        carriedUsd: 0,
        carriedUsedUsd: 0,
      },
      $inc: { revision: 1 },
    },
  );
};

export const giftUsage = async (payer: string, usd: number): Promise<UsageBalanceDocument> => {
  await balanceOf(payer);
  await UsageBalanceModel.updateOne({ payer }, { $inc: { giftedUsd: usd, revision: 1 } });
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
    { payer, revision: balance.revision },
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
    { payer, paygSubscriptionId: subscriptionId },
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
    { payer, paygSubscriptionId: subscriptionId },
    { $set: { paygStatus: PAYG_CANCELING }, $inc: { revision: 1 } },
  );
};

export const setPaygLimit = async (payer: string, limitUsd: number): Promise<void> => {
  await balanceOf(payer);
  await UsageBalanceModel.updateOne({ payer }, { $set: { paygLimitUsd: limitUsd }, $inc: { revision: 1 } });
  await settleUsage(payer);
  await noteUsageBack(payer);
};
