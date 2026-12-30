import {
  type PaidPlan,
  PLAN_PRICE_USD,
  type UsageDatedPart,
  type UsagePart,
  type UsagePaygPart,
  type UsageSummary,
} from '@gtp/shared';
import {
  ANON_IP_USD_PER_DAY,
  CENTS_PER_USD,
  CHECK_RESERVE_USD,
  CHECK_STALE_MS,
  GEMINI_USD_PER_MILLION,
  INCLUDED_USAGE_WALLETS,
  IP_PAYER_PREFIX,
  IP_USAGE_BUCKET_MS,
  IP_USAGE_WINDOW_MS,
  OVER_USD_RATE,
  OVERDUE_SUBSCRIPTION_STATUSES,
  PAYG_CANCELING,
  PAYG_MARKUP,
  PLAN_USAGE_SHARE,
  STRIPE_SUBSCRIPTION_STATUS,
  TEAM_PAYER_PREFIX,
  TOKENS_PER_MILLION,
  USAGE_WALLETS,
} from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { networkOf } from '@/functions/http';
import type {
  CheckNeed,
  GeminiTokenCounts,
  SettledUsage,
  UsageBalanceDocument,
  UsageBucket,
  UsageHold,
  UsageLedger,
  UsageRooms,
  UsageSpend,
  UsageWallet,
} from '@/types';

export const ipPayer = (address: string): string => `${IP_PAYER_PREFIX}${networkOf(address)}`;

export const isIpPayer = (payer: string): boolean => payer.startsWith(IP_PAYER_PREFIX);

export const teamPayer = (teamId: string): string => `${TEAM_PAYER_PREFIX}${teamId}`;

export const isTeamPayer = (payer: string): boolean => payer.startsWith(TEAM_PAYER_PREFIX);

export const teamIdOfPayer = (payer: string): string => payer.slice(TEAM_PAYER_PREFIX.length);

export const askedByFilter = (payer: string): Record<string, unknown> =>
  isTeamPayer(payer) ? { teamId: teamIdOfPayer(payer) } : { requesterEmailHash: lookupHash(payer), teamId: null };

export const tokenTotal = ({ input, output, thinking }: GeminiTokenCounts): number => input + output + thinking;

export const usdOf = (tokens: GeminiTokenCounts, at: Date): number => {
  const price = GEMINI_USD_PER_MILLION.find(({ from }) => at >= from);
  if (!price) return 0;
  const uncached = Math.max(0, tokens.input - tokens.cached);
  const billed =
    uncached * price.input + tokens.cached * price.cached + (tokens.output + tokens.thinking) * price.output;
  return billed / TOKENS_PER_MILLION;
};

const windowBuckets = (buckets: UsageBucket[], now: Date): UsageBucket[] =>
  buckets.filter(({ at }) => now.getTime() - at.getTime() < IP_USAGE_WINDOW_MS);

const addToBuckets = (buckets: UsageBucket[], usd: number, now: Date): UsageBucket[] => {
  const at = new Date(Math.floor(now.getTime() / IP_USAGE_BUCKET_MS) * IP_USAGE_BUCKET_MS);
  const kept = windowBuckets(buckets, now);
  const current = kept.find((bucket) => bucket.at.getTime() === at.getTime());
  if (!current) return [...kept, { at, usd }];
  return kept.map((bucket) => (bucket === current ? { at, usd: bucket.usd + usd } : bucket));
};

const monthRunning = (balance: UsageBalanceDocument, now: Date): boolean =>
  balance.periodEnd !== null && (now < balance.periodEnd || balance.status === STRIPE_SUBSCRIPTION_STATUS.active);

export const planUsable = (balance: UsageBalanceDocument, now: Date): boolean =>
  monthRunning(balance, now) && !OVERDUE_SUBSCRIPTION_STATUSES.includes(balance.status);

export const monthlyRoom = (balance: UsageBalanceDocument, now: Date): number =>
  planUsable(balance, now) ? Math.max(0, balance.monthlyUsd - balance.monthlyUsedUsd) : 0;

const giftedRoom = (balance: UsageBalanceDocument): number => Math.max(0, balance.giftedUsd - balance.giftedUsedUsd);

const paygUsable = (balance: UsageBalanceDocument): boolean =>
  balance.paygSubscriptionId !== null && balance.paygStatus === STRIPE_SUBSCRIPTION_STATUS.active;

const paygRoom = (balance: UsageBalanceDocument): number =>
  paygUsable(balance) ? Math.max(0, (balance.paygLimitUsd ?? 0) - balance.paygUsedUsd) / PAYG_MARKUP : 0;

const freeRoom = (balance: UsageBalanceDocument): number => Math.max(0, balance.freeUsd - balance.freeUsedUsd);

const roomsOf = (balance: UsageBalanceDocument, now: Date): UsageRooms => ({
  monthly: monthlyRoom(balance, now),
  gifted: giftedRoom(balance),
  free: freeRoom(balance),
  payg: paygRoom(balance),
});

const isPaidPlan = (plan: string | null): plan is PaidPlan => plan !== null && plan in PLAN_USAGE_SHARE;

export const planGrantUsd = (plan: PaidPlan): number =>
  Math.round(PLAN_PRICE_USD[plan] * PLAN_USAGE_SHARE[plan] * CENTS_PER_USD) / CENTS_PER_USD;

const planRate = (plan: string | null): number => (isPaidPlan(plan) ? 1 / PLAN_USAGE_SHARE[plan] : OVER_USD_RATE);

const ratesOf = (balance: UsageBalanceDocument): UsageRooms => ({
  monthly: planRate(balance.plan),
  gifted: OVER_USD_RATE,
  free: OVER_USD_RATE,
  payg: PAYG_MARKUP,
});

const settle = (balance: UsageBalanceDocument, now: Date, wallets: UsageWallet[]): SettledUsage => {
  const rates = ratesOf(balance);
  return wallets.reduce<SettledUsage>(
    ({ rooms, owedUsd }, wallet) => {
      const paid = Math.min(owedUsd, rooms[wallet] * rates[wallet]);
      return { rooms: { ...rooms, [wallet]: rooms[wallet] - paid / rates[wallet] }, owedUsd: owedUsd - paid };
    },
    { rooms: roomsOf(balance, now), owedUsd: Math.max(0, balance.overUsd) * OVER_USD_RATE },
  );
};

const roomSum = (rooms: UsageRooms, wallets: UsageWallet[]): number =>
  wallets.reduce((sum, wallet) => sum + rooms[wallet], 0);

const takeFrom = (rooms: UsageRooms, usd: number): SettledUsage =>
  USAGE_WALLETS.reduce<SettledUsage>(
    ({ rooms: left, owedUsd }, wallet) => {
      const taken = Math.min(owedUsd, left[wallet]);
      return { rooms: { ...left, [wallet]: left[wallet] - taken }, owedUsd: owedUsd - taken };
    },
    { rooms, owedUsd: usd },
  );

export const spendFrom = (balance: UsageBalanceDocument, usd: number, now: Date): UsageSpend => {
  const unchanged: UsageSpend = {
    monthlyUsedUsd: balance.monthlyUsedUsd,
    giftedUsedUsd: balance.giftedUsedUsd,
    freeUsedUsd: balance.freeUsedUsd,
    paygUsedUsd: balance.paygUsedUsd,
    overUsd: balance.overUsd,
    buckets: balance.buckets,
  };
  if (isIpPayer(balance.payer)) return { ...unchanged, buckets: addToBuckets(balance.buckets, usd, now) };

  const start = roomsOf(balance, now);
  const settled = settle(balance, now, USAGE_WALLETS);
  const { rooms, owedUsd: unpaid } = takeFrom(settled.rooms, usd);
  const used = (wallet: UsageWallet): number => start[wallet] - rooms[wallet];

  return {
    ...unchanged,
    monthlyUsedUsd: balance.monthlyUsedUsd + used('monthly'),
    giftedUsedUsd: balance.giftedUsedUsd + used('gifted'),
    freeUsedUsd: balance.freeUsedUsd + used('free'),
    paygUsedUsd: balance.paygUsedUsd + used('payg') * PAYG_MARKUP,
    overUsd: settled.owedUsd / OVER_USD_RATE + unpaid,
  };
};

const settledRooms = (balance: UsageBalanceDocument, now: Date): UsageRooms =>
  settle(balance, now, INCLUDED_USAGE_WALLETS).rooms;

export const includedLeftUsd = (balance: UsageBalanceDocument, now: Date): number => {
  if (isIpPayer(balance.payer)) {
    const spent = windowBuckets(balance.buckets, now).reduce((sum, bucket) => sum + bucket.usd, 0);
    return ANON_IP_USD_PER_DAY - spent;
  }
  const { rooms, owedUsd } = settle(balance, now, INCLUDED_USAGE_WALLETS);
  return roomSum(rooms, INCLUDED_USAGE_WALLETS) - owedUsd / OVER_USD_RATE;
};

export const owedUsdOf = (balance: UsageBalanceDocument, now: Date): number =>
  isIpPayer(balance.payer) ? 0 : settle(balance, now, INCLUDED_USAGE_WALLETS).owedUsd;

export const remainingUsd = (balance: UsageBalanceDocument, now: Date): number => {
  if (isIpPayer(balance.payer)) return includedLeftUsd(balance, now);
  const { rooms, owedUsd } = settle(balance, now, USAGE_WALLETS);
  return roomSum(rooms, USAGE_WALLETS) - owedUsd / OVER_USD_RATE;
};

// A crashed check stops renewing its hold, so the hold lapses with it
export const liveHolds = (balance: UsageBalanceDocument, now: Date): UsageHold[] =>
  balance.holds.filter((hold) => now.getTime() - hold.at.getTime() < CHECK_STALE_MS);

export const heldUsd = (holds: UsageHold[]): number => holds.reduce((sum, hold) => sum + Math.max(0, hold.usd), 0);

// The questions of one request start together, so all their needs must fit; their own holds don't count
export const checkNeedUsd = (
  balance: UsageBalanceDocument,
  now: Date,
  needs: CheckNeed[] = [],
  countHolds = true,
): number => {
  const others = countHolds
    ? liveHolds(balance, now).filter((hold) => !needs.some((need) => need.questionId === hold.questionId))
    : [];
  const needed = needs.length ? needs.reduce((sum, need) => sum + need.usd, 0) : CHECK_RESERVE_USD;
  return needed + heldUsd(others);
};

export const canStartCheck = (
  balance: UsageBalanceDocument,
  now: Date,
  needs: CheckNeed[] = [],
  countHolds = true,
): boolean =>
  (!isTeamPayer(balance.payer) || planUsable(balance, now)) &&
  remainingUsd(balance, now) > checkNeedUsd(balance, now, needs, countHolds);

// The next plan replaces what's left of this one, so it only starts early when its own usage covers the need
const scheduledPlanCovers = (balance: UsageBalanceDocument, now: Date, needUsd: number): boolean => {
  const { scheduledPlan: plan } = balance;
  if (!isPaidPlan(plan)) return false;
  return remainingUsd({ ...balance, plan, monthlyUsd: planGrantUsd(plan), monthlyUsedUsd: 0 }, now) > needUsd;
};

export const canStartScheduledPlan = (balance: UsageBalanceDocument, now: Date, needUsd = 0): boolean =>
  balance.subscriptionId !== null &&
  balance.cancelsAt === null &&
  !balance.earlyStartTried &&
  planUsable(balance, now) &&
  monthlyRoom(balance, now) <= needUsd &&
  scheduledPlanCovers(balance, now, needUsd);

export const canPayForCheck = (balance: UsageBalanceDocument, now: Date, needs: CheckNeed[]): boolean => {
  const countHolds = needs.length > 0;
  return (
    canStartCheck(balance, now, needs, countHolds) ||
    canStartScheduledPlan(balance, now, checkNeedUsd(balance, now, needs, countHolds))
  );
};

const totalUsd = (balance: UsageBalanceDocument, now: Date): number => {
  if (isIpPayer(balance.payer)) return ANON_IP_USD_PER_DAY;
  const monthly = monthRunning(balance, now) ? balance.monthlyUsd : 0;
  const gifted = giftedRoom(balance) > 0 ? balance.giftedUsd : 0;
  const free = balance.freeUsd > balance.freeUsedUsd ? balance.freeUsd : 0;
  return monthly + gifted + free;
};

const resetOf = (balance: UsageBalanceDocument, now: Date): Date | null => {
  if (!isIpPayer(balance.payer)) return monthRunning(balance, now) ? balance.periodEnd : null;
  const [oldest] = windowBuckets(balance.buckets, now).sort((a, b) => a.at.getTime() - b.at.getTime());
  return oldest ? new Date(oldest.at.getTime() + IP_USAGE_WINDOW_MS) : null;
};

const percentOf = (left: number, total: number): number =>
  total > 0 ? Math.min(100, Math.max(0, (left / total) * 100)) : 0;

const monthlyPart = (balance: UsageBalanceDocument, now: Date, rooms: UsageRooms): UsageDatedPart | null => {
  if (!balance.plan || !balance.periodEnd || !monthRunning(balance, now)) return null;
  return {
    leftPercent: percentOf(rooms.monthly, balance.monthlyUsd),
    endsAt: balance.periodEnd.toISOString(),
  };
};

const giftedPart = (balance: UsageBalanceDocument, rooms: UsageRooms): UsagePart | null =>
  rooms.gifted > 0 ? { leftPercent: percentOf(rooms.gifted, balance.giftedUsd) } : null;

const freePart = (balance: UsageBalanceDocument, rooms: UsageRooms, hasOtherParts: boolean): UsagePart | null => {
  if (!balance.freeUsd || (!rooms.free && hasOtherParts)) return null;
  return { leftPercent: percentOf(rooms.free, balance.freeUsd) };
};

// Debt the limit can still pay counts as used, so only what nothing can pay shows as owed
const paygPart = (balance: UsageBalanceDocument, now: Date): UsagePaygPart | null => {
  if (isIpPayer(balance.payer)) return null;
  const { rooms, owedUsd } = settle(balance, now, USAGE_WALLETS);
  const paygDebtUsd = (paygRoom(balance) - rooms.payg) * PAYG_MARKUP;
  return {
    on: balance.paygSubscriptionId !== null && balance.paygStatus !== PAYG_CANCELING,
    overdue: balance.paygSubscriptionId !== null && OVERDUE_SUBSCRIPTION_STATUSES.includes(balance.paygStatus),
    usable: paygUsable(balance) && remainingUsd(balance, now) > 0,
    limitUsd: balance.paygLimitUsd,
    usedUsd: balance.paygSubscriptionId
      ? Math.round((balance.paygUsedUsd + paygDebtUsd) * CENTS_PER_USD) / CENTS_PER_USD
      : 0,
    owedUsd: Math.ceil(owedUsd * CENTS_PER_USD) / CENTS_PER_USD,
    checkReserveUsd: CHECK_RESERVE_USD * PAYG_MARKUP,
    resetsAt: balance.paygPeriodEnd?.toISOString() ?? null,
  };
};

export const usageSummaryOf = (balance: UsageBalanceDocument, now: Date, needs: CheckNeed[] = []): UsageSummary => {
  const rooms = settledRooms(balance, now);
  const monthly = monthlyPart(balance, now, rooms);
  const gifted = giftedPart(balance, rooms);
  return {
    plan: balance.plan,
    leftPercent: percentOf(includedLeftUsd(balance, now), totalUsd(balance, now)),
    resetsAt: resetOf(balance, now)?.toISOString() ?? null,
    monthly,
    gifted,
    free: freePart(balance, rooms, Boolean(monthly) || Boolean(gifted)),
    payg: paygPart(balance, now),
    tokensUsed: balance.tokensUsed,
    anonymous: isIpPayer(balance.payer),
    subscribed: Boolean(balance.subscriptionId),
    cancelsAt: balance.cancelsAt?.toISOString() ?? null,
    endsOnCancel: balance.subscriptionId !== null && balance.status !== STRIPE_SUBSCRIPTION_STATUS.active,
    scheduledPlan: balance.scheduledPlan,
    canPayForCheck: canPayForCheck(balance, now, needs),
  };
};

const grantedUsd = ({ monthlyUsd, giftedUsd, freeUsd }: UsageBalanceDocument): number =>
  monthlyUsd + giftedUsd + freeUsd;

export const usageLedgerOf = (balance: UsageBalanceDocument, now: Date): UsageLedger => {
  const allocatedUsd = totalUsd(balance, now) || grantedUsd(balance);
  const leftUsd = Math.max(0, includedLeftUsd(balance, now));
  return {
    allocatedUsd,
    usedUsd: Math.max(0, allocatedUsd - leftUsd),
    remainingUsd: leftUsd,
    usedPercent: allocatedUsd > 0 ? 100 - percentOf(leftUsd, allocatedUsd) : 0,
  };
};

const paygTotalUsd = (balance: UsageBalanceDocument): number =>
  paygUsable(balance) ? (balance.paygLimitUsd ?? 0) / PAYG_MARKUP : 0;

export const checkRoomUsedPercent = (balance: UsageBalanceDocument, now: Date): number => {
  const totalRoomUsd = usageLedgerOf(balance, now).allocatedUsd + paygTotalUsd(balance) - CHECK_RESERVE_USD;
  return 100 - percentOf(remainingUsd(balance, now) - CHECK_RESERVE_USD, totalRoomUsd);
};
