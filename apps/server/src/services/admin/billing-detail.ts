import { PAY_AS_YOU_GO, REQUEST_STATUS } from '@gtp/shared';
import { trusted } from 'mongoose';
import type Stripe from 'stripe';
import { ADMIN_DAY_FORMAT, ADMIN_DEPLOYMENTS, CENTS_PER_USD, STRIPE_LIST_MAX } from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { AccountModel, GeminiUsageModel, RequestModel } from '@/models';
import { invoiceOf } from '@/services/billing/details';
import { planOfPrice } from '@/services/billing/prices';
import { stripe } from '@/services/billing/stripe';
import { COST_USD, costFields } from '@/services/usage/gemini-costs';
import { heldUsd, liveHolds, teamPayer, usageLedgerOf } from '@/services/usage/spend';
import type {
  AdminBalance,
  AdminCostRow,
  AdminInvoice,
  AdminRange,
  AdminSubscription,
  AdminUserDetail,
  UsageBalanceDocument,
} from '@/types';
import { loadUserSnapshot, ownPayersOf, usageMatch, userOf } from './billing-snapshot';

const isoOf = (date: Date | null | undefined): string | null => date?.toISOString() ?? null;

const fromSeconds = (seconds: number | null | undefined): string | null =>
  seconds ? new Date(seconds * 1000).toISOString() : null;

const balanceOf = (balance: UsageBalanceDocument | undefined, now: Date): AdminBalance | null => {
  if (!balance) return null;
  return {
    payer: balance.payer,
    plan: balance.plan,
    status: balance.status,
    periodStart: isoOf(balance.periodStart),
    periodEnd: isoOf(balance.periodEnd),
    cancelsAt: isoOf(balance.cancelsAt),
    monthlyUsd: balance.monthlyUsd,
    monthlyUsedUsd: balance.monthlyUsedUsd,
    giftedUsd: balance.giftedUsd,
    giftedUsedUsd: balance.giftedUsedUsd,
    freeUsd: balance.freeUsd,
    freeUsedUsd: balance.freeUsedUsd,
    overUsd: balance.overUsd,
    tokensUsed: balance.tokensUsed,
    heldUsd: heldUsd(liveHolds(balance, now)),
    stripeCustomerId: balance.stripeCustomerId,
    subscriptionId: balance.subscriptionId,
    payg: {
      subscriptionId: balance.paygSubscriptionId,
      status: balance.paygStatus,
      limitUsd: balance.paygLimitUsd,
      usedUsd: balance.paygUsedUsd,
      reportedUsd: balance.paygReportedUsd,
      periodStart: isoOf(balance.paygPeriodStart),
      periodEnd: isoOf(balance.paygPeriodEnd),
    },
    ledger: usageLedgerOf(balance, now),
  };
};

const costsOf = (payers: string[], range: AdminRange, key: unknown) =>
  GeminiUsageModel.aggregate<AdminCostRow & { _id: string }>([
    { $match: usageMatch(range, payers) },
    {
      $group: {
        _id: key,
        calls: { $sum: 1 },
        tokens: { $sum: { $add: ['$tokens.input', '$tokens.output', '$tokens.thinking'] } },
        ...costFields(),
      },
    },
    { $project: { _id: 0, key: '$_id', calls: 1, tokens: 1, usd: COST_USD } },
  ]);

const adminInvoiceOf = async (invoice: Stripe.Invoice): Promise<AdminInvoice> => {
  const { plan, payAsYouGo, paidAt } = await invoiceOf(invoice);
  return {
    id: invoice.id ?? '',
    number: invoice.number,
    status: invoice.status,
    createdAt: new Date(invoice.created * 1000).toISOString(),
    paidAt: invoice.status === 'paid' ? paidAt : null,
    amountDueUsd: invoice.amount_due / CENTS_PER_USD,
    amountPaidUsd: invoice.amount_paid / CENTS_PER_USD,
    currency: invoice.currency,
    plan,
    payAsYouGo,
  };
};

const subscriptionOf = async (subscription: Stripe.Subscription): Promise<AdminSubscription> => {
  const [item] = subscription.items.data;
  const kind =
    subscription.metadata.kind === PAY_AS_YOU_GO ? PAY_AS_YOU_GO : item && (await planOfPrice(item.price.id));
  return {
    id: subscription.id,
    kind: kind || null,
    status: subscription.status,
    createdAt: new Date(subscription.created * 1000).toISOString(),
    periodEnd: fromSeconds(item?.current_period_end),
    cancelAt: fromSeconds(subscription.cancel_at),
    canceledAt: fromSeconds(subscription.canceled_at),
    endedAt: fromSeconds(subscription.ended_at),
  };
};

const stripeHistoryOf = async (customerIds: string[]) => {
  try {
    const lists = await Promise.all(
      customerIds.map((customer) =>
        Promise.all([
          stripe.invoices.list({ customer, limit: STRIPE_LIST_MAX }),
          stripe.subscriptions.list({ customer, status: 'all', limit: STRIPE_LIST_MAX }),
        ]),
      ),
    );
    const invoices = await Promise.all(lists.flatMap(([invoiceList]) => invoiceList.data).map(adminInvoiceOf));
    const subscriptions = await Promise.all(
      lists.flatMap(([, subscriptionList]) => subscriptionList.data).map(subscriptionOf),
    );
    return {
      invoices: invoices.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      subscriptions: subscriptions.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      billingAvailable: true,
    };
  } catch (error) {
    Logger.error('Loading Stripe history for the admin billing page failed:', error);
    return { invoices: [], subscriptions: [], billingAvailable: false };
  }
};

export const userDetailOf = async (id: string, range: AdminRange): Promise<AdminUserDetail | null> => {
  const account = await AccountModel.findOne(
    { googleSub: id, deployments: trusted({ $in: ADMIN_DEPLOYMENTS }) },
    { _id: 0, googleSub: 1, email: 1, displayName: 1, createdAt: 1, accessGrantedAt: 1, signedOutAt: 1 },
  ).lean<{
    googleSub: string;
    email: string;
    displayName?: string;
    createdAt?: Date;
    accessGrantedAt?: Date | null;
    signedOutAt?: Date | null;
  }>();
  if (!account) return null;
  const snapshot = await loadUserSnapshot(account, range);
  const user = userOf(snapshot, account);
  const { email } = user;
  const personal = snapshot.balances.get(email);
  const team = user.team ? snapshot.balances.get(teamPayer(user.team.teamId)) : undefined;
  const payers = ownPayersOf(snapshot, email);
  const customers = payers.flatMap((payer) => snapshot.balances.get(payer)?.stripeCustomerId ?? []);
  const [costsByFeature, costsByDay, history, requestsAnswered] = await Promise.all([
    costsOf(payers, range, '$feature'),
    costsOf(payers, range, { $dateToString: { format: ADMIN_DAY_FORMAT, date: '$createdAt' } }),
    stripeHistoryOf(customers),
    RequestModel.countDocuments({
      subjectEmailHash: lookupHash(email),
      status: REQUEST_STATUS.completed,
      deployment: trusted({ $in: ADMIN_DEPLOYMENTS }),
    }),
  ]);
  return {
    user,
    personal: balanceOf(personal, snapshot.now),
    team: balanceOf(team, snapshot.now),
    activity: {
      signedOutAt: isoOf(account.signedOutAt),
      requestsAnswered,
      lastAskedAt: isoOf(snapshot.asked.get(lookupHash(email))?.last),
    },
    costsByFeature: costsByFeature.sort((a, b) => b.usd - a.usd),
    costsByDay: costsByDay.sort((a, b) => b.key.localeCompare(a.key)),
    ...history,
  };
};
