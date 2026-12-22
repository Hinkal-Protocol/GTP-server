import type { UsageCarriedPart, UsageDatedPart, UsagePart, UsagePaygPart, UsageSummary } from '@gtp/shared';
import {
  ANON_IP_USD_PER_DAY,
  CENTS_PER_USD,
  CHECK_RESERVE_USD,
  CHECK_STALE_MS,
  GEMINI_USD_PER_MILLION,
  IP_PAYER_PREFIX,
  IP_USAGE_BUCKET_MS,
  IP_USAGE_WINDOW_MS,
  OVERDUE_SUBSCRIPTION_STATUSES,
  PAYG_CANCELING,
  PAYG_MARKUP,
  STRIPE_SUBSCRIPTION_STATUS,
  TEAM_PAYER_PREFIX,
  TOKENS_PER_MILLION,
} from '@/constants';
import { networkOf } from '@/functions/http';
import type { GeminiTokenCounts, UsageBalanceDocument, UsageBucket, UsageHold, UsageSpend } from '@/types';

export const ipPayer = (address: string): string => `${IP_PAYER_PREFIX}${networkOf(address)}`;

export const isIpPayer = (payer: string): boolean => payer.startsWith(IP_PAYER_PREFIX);

export const teamPayer = (teamId: string): string => `${TEAM_PAYER_PREFIX}${teamId}`;

export const isTeamPayer = (payer: string): boolean => payer.startsWith(TEAM_PAYER_PREFIX);

export const teamIdOfPayer = (payer: string): string => payer.slice(TEAM_PAYER_PREFIX.length);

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

const monthlyRoom = (balance: UsageBalanceDocument, now: Date): number =>
  planUsable(balance, now) ? Math.max(0, balance.monthlyUsd - balance.monthlyUsedUsd) : 0;

const carriedRoom = (balance: UsageBalanceDocument, now: Date): number =>
  planUsable(balance, now) ? Math.max(0, balance.carriedUsd - balance.carriedUsedUsd) : 0;

const giftedRoom = (balance: UsageBalanceDocument): number => Math.max(0, balance.giftedUsd - balance.giftedUsedUsd);

const paygUsable = (balance: UsageBalanceDocument): boolean =>
  balance.paygSubscriptionId !== null && balance.paygStatus === STRIPE_SUBSCRIPTION_STATUS.active;

const paygRoom = (balance: UsageBalanceDocument): number =>
  paygUsable(balance) ? Math.max(0, (balance.paygLimitUsd ?? 0) - balance.paygUsedUsd) / PAYG_MARKUP : 0;

export const spendFrom = (balance: UsageBalanceDocument, usd: number, now: Date): UsageSpend => {
  const unchanged: UsageSpend = {
    carriedUsedUsd: balance.carriedUsedUsd,
    monthlyUsedUsd: balance.monthlyUsedUsd,
    giftedUsedUsd: balance.giftedUsedUsd,
    freeUsedUsd: balance.freeUsedUsd,
    paygUsedUsd: balance.paygUsedUsd,
    overUsd: balance.overUsd,
    buckets: balance.buckets,
  };
  if (isIpPayer(balance.payer)) return { ...unchanged, buckets: addToBuckets(balance.buckets, usd, now) };

  const owed = usd + balance.overUsd;
  const toCarried = Math.min(owed, carriedRoom(balance, now));
  const toMonthly = Math.min(owed - toCarried, monthlyRoom(balance, now));
  const left = owed - toCarried - toMonthly;
  const toGifted = Math.min(left, giftedRoom(balance));
  const toFree = Math.min(left - toGifted, Math.max(0, balance.freeUsd - balance.freeUsedUsd));
  const unpaid = left - toGifted - toFree;
  const toPayg = Math.min(unpaid, paygRoom(balance));

  return {
    ...unchanged,
    carriedUsedUsd: balance.carriedUsedUsd + toCarried,
    monthlyUsedUsd: balance.monthlyUsedUsd + toMonthly,
    giftedUsedUsd: balance.giftedUsedUsd + toGifted,
    freeUsedUsd: balance.freeUsedUsd + toFree,
    paygUsedUsd: balance.paygUsedUsd + toPayg * PAYG_MARKUP,
    overUsd: unpaid - toPayg,
  };
};

export const includedLeftUsd = (balance: UsageBalanceDocument, now: Date): number => {
  if (isIpPayer(balance.payer)) {
    const spent = windowBuckets(balance.buckets, now).reduce((sum, bucket) => sum + bucket.usd, 0);
    return ANON_IP_USD_PER_DAY - spent;
  }
  const free = Math.max(0, balance.freeUsd - balance.freeUsedUsd);
  return carriedRoom(balance, now) + monthlyRoom(balance, now) + giftedRoom(balance) + free - balance.overUsd;
};

export const remainingUsd = (balance: UsageBalanceDocument, now: Date): number =>
  includedLeftUsd(balance, now) + paygRoom(balance);

// A crashed check stops renewing its hold, so the hold lapses with it
export const liveHolds = (balance: UsageBalanceDocument, now: Date): UsageHold[] =>
  balance.holds.filter((hold) => now.getTime() - hold.at.getTime() < CHECK_STALE_MS);

export const heldUsd = (holds: UsageHold[]): number => holds.reduce((sum, hold) => sum + hold.usd, 0);

export const holdsAfterSpend = (holds: UsageHold[], questionId: string, usd: number): UsageHold[] =>
  holds.map((hold) => (hold.questionId === questionId ? { ...hold, usd: Math.max(0, hold.usd - usd) } : hold));

export const canStartCheck = (balance: UsageBalanceDocument, now: Date): boolean =>
  (!isTeamPayer(balance.payer) || planUsable(balance, now)) &&
  remainingUsd(balance, now) - heldUsd(liveHolds(balance, now)) > CHECK_RESERVE_USD;

const totalUsd = (balance: UsageBalanceDocument, now: Date): number => {
  if (isIpPayer(balance.payer)) return ANON_IP_USD_PER_DAY;
  const monthly = monthRunning(balance, now) ? balance.monthlyUsd : 0;
  const carried = carriedRoom(balance, now) > 0 ? balance.carriedUsd : 0;
  const gifted = giftedRoom(balance) > 0 ? balance.giftedUsd : 0;
  const free = balance.freeUsd > balance.freeUsedUsd ? balance.freeUsd : 0;
  return monthly + carried + gifted + free;
};

const resetOf = (balance: UsageBalanceDocument, now: Date): Date | null => {
  if (!isIpPayer(balance.payer)) return monthRunning(balance, now) ? balance.periodEnd : null;
  const [oldest] = windowBuckets(balance.buckets, now).sort((a, b) => a.at.getTime() - b.at.getTime());
  return oldest ? new Date(oldest.at.getTime() + IP_USAGE_WINDOW_MS) : null;
};

const percentOf = (left: number, total: number): number =>
  total > 0 ? Math.min(100, Math.max(0, (left / total) * 100)) : 0;

const monthlyPart = (balance: UsageBalanceDocument, now: Date): UsageDatedPart | null => {
  if (!balance.plan || !balance.periodEnd || !monthRunning(balance, now)) return null;
  return {
    leftPercent: percentOf(monthlyRoom(balance, now), balance.monthlyUsd),
    endsAt: balance.periodEnd.toISOString(),
  };
};

const carriedPart = (balance: UsageBalanceDocument, now: Date): UsageCarriedPart | null => {
  if (!balance.carriedPlan || !balance.periodEnd || carriedRoom(balance, now) <= 0) return null;
  return {
    leftPercent: percentOf(carriedRoom(balance, now), balance.carriedUsd),
    endsAt: balance.periodEnd.toISOString(),
    plan: balance.carriedPlan,
  };
};

const giftedPart = (balance: UsageBalanceDocument): UsagePart | null =>
  giftedRoom(balance) > 0 ? { leftPercent: percentOf(giftedRoom(balance), balance.giftedUsd) } : null;

const freePart = (balance: UsageBalanceDocument, hasOtherParts: boolean): UsagePart | null => {
  const left = Math.max(0, balance.freeUsd - balance.freeUsedUsd);
  if (!balance.freeUsd || (!left && hasOtherParts)) return null;
  return { leftPercent: percentOf(left, balance.freeUsd) };
};

const paygPart = (balance: UsageBalanceDocument, now: Date): UsagePaygPart | null => {
  if (isIpPayer(balance.payer)) return null;
  return {
    on: balance.paygSubscriptionId !== null && balance.paygStatus !== PAYG_CANCELING,
    overdue: balance.paygSubscriptionId !== null && OVERDUE_SUBSCRIPTION_STATUSES.includes(balance.paygStatus),
    usable: paygUsable(balance) && remainingUsd(balance, now) > 0,
    limitUsd: balance.paygLimitUsd,
    usedUsd: balance.paygSubscriptionId ? Math.round(balance.paygUsedUsd * CENTS_PER_USD) / CENTS_PER_USD : 0,
    owedUsd: Math.ceil(Math.max(0, -includedLeftUsd(balance, now)) * PAYG_MARKUP * CENTS_PER_USD) / CENTS_PER_USD,
    checkReserveUsd: CHECK_RESERVE_USD * PAYG_MARKUP,
    resetsAt: balance.paygPeriodEnd?.toISOString() ?? null,
  };
};

export const usageSummaryOf = (balance: UsageBalanceDocument, now: Date): UsageSummary => {
  const monthly = monthlyPart(balance, now);
  const carried = carriedPart(balance, now);
  const gifted = giftedPart(balance);
  return {
    plan: balance.plan,
    leftPercent: percentOf(includedLeftUsd(balance, now), totalUsd(balance, now)),
    resetsAt: resetOf(balance, now)?.toISOString() ?? null,
    monthly,
    carried,
    gifted,
    free: freePart(balance, Boolean(monthly) || Boolean(carried) || Boolean(gifted)),
    payg: paygPart(balance, now),
    tokensUsed: balance.tokensUsed,
    anonymous: isIpPayer(balance.payer),
    subscribed: Boolean(balance.subscriptionId),
    cancelsAt: balance.cancelsAt?.toISOString() ?? null,
    canPayForCheck: canStartCheck(balance, now),
  };
};
