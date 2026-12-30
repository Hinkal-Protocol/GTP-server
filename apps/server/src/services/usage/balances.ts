import { sleep } from '@gtp/shared';
import { trusted } from 'mongoose';
import {
  CHECK_STALE_MS,
  FREE_GRANT_USD,
  HOLD_RETRY_JITTER_MS,
  HOLD_WRITE_RETRIES,
  IP_USAGE_WINDOW_MS,
  USAGE_RETRY_JITTER_MS,
  USAGE_WRITE_RETRIES,
} from '@/constants';
import { HoldRaceError } from '@/errors';
import { lookupHash } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { UsageBalanceModel } from '@/models';
import { reportPaygUsage } from '@/services/billing/meter';
import type { StoredUsageBalance, UsageBalanceDocument } from '@/types';
import { heldUsd, isIpPayer, isTeamPayer, liveHolds, remainingUsd, spendFrom } from './spend';

const startingBalance = (payer: string) => ({
  payer,
  payerHash: lookupHash(payer),
  freeUsd: isIpPayer(payer) || isTeamPayer(payer) ? 0 : FREE_GRANT_USD,
});

export const withDefaults = (balance: StoredUsageBalance): UsageBalanceDocument => ({
  ...balance,
  giftedUsd: balance.giftedUsd ?? 0,
  giftedUsedUsd: balance.giftedUsedUsd ?? 0,
  paygSubscriptionId: balance.paygSubscriptionId ?? null,
  paygStatus: balance.paygStatus ?? null,
  paygLimitUsd: balance.paygLimitUsd ?? null,
  paygPeriodStart: balance.paygPeriodStart ?? null,
  paygPeriodEnd: balance.paygPeriodEnd ?? null,
  paygUsedUsd: balance.paygUsedUsd ?? 0,
  paygReportedUsd: balance.paygReportedUsd ?? 0,
  holds: balance.holds ?? [],
  holdsRevision: balance.holdsRevision ?? 0,
  scheduledPlan: balance.scheduledPlan ?? null,
  earlyStartTried: balance.earlyStartTried ?? false,
  switchClaimedUntil: balance.switchClaimedUntil ?? null,
});

export const newBalance = (payer: string): UsageBalanceDocument =>
  new UsageBalanceModel(startingBalance(payer)).toObject<UsageBalanceDocument>({ getters: true, virtuals: false });

export const peekBalance = async (payer: string): Promise<UsageBalanceDocument> => {
  const balance = await UsageBalanceModel.findOne({ payerHash: lookupHash(payer) }).lean<StoredUsageBalance>();
  return balance ? withDefaults(balance) : newBalance(payer);
};

export const usageRevisionOf = async (payer: string): Promise<number> =>
  (
    await UsageBalanceModel.findOne({ payerHash: lookupHash(payer) }, { revision: 1 }).lean<
      Pick<UsageBalanceDocument, 'revision'>
    >()
  )?.revision ?? 0;

export const balanceOf = async (payer: string): Promise<UsageBalanceDocument> => {
  const balance = await UsageBalanceModel.findOneAndUpdate(
    { payerHash: lookupHash(payer) },
    { $setOnInsert: startingBalance(payer) },
    { upsert: true, new: true },
  ).lean<StoredUsageBalance>();
  if (!balance) throw new Error(`No usage balance for ${payer}`);
  return withDefaults(balance);
};

export const spendUsage = async (
  payer: string,
  usd: number,
  tokens: number,
  questionId: string | null = null,
  attempt = 0,
): Promise<void> => {
  const balance = await balanceOf(payer);
  const now = new Date();
  const expiry = isIpPayer(payer) ? { expiresAt: new Date(now.getTime() + IP_USAGE_WINDOW_MS) } : {};
  const spend = spendFrom(balance, usd, now);
  const held = Boolean(questionId) && balance.holds.some((hold) => hold.questionId === questionId);
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), revision: balance.revision },
    {
      $set: { ...spend, ...expiry },
      $inc: { revision: 1, tokensUsed: tokens, ...(held && { 'holds.$[own].usd': -usd }) },
    },
    held ? { arrayFilters: [{ 'own.questionId': questionId }] } : {},
  );
  if (modifiedCount) {
    if (spend.paygUsedUsd > balance.paygUsedUsd) {
      reportPaygUsage(payer).catch((error: unknown) => Logger.error('Reporting pay-as-you-go usage failed:', error));
    }
    return;
  }
  if (attempt < USAGE_WRITE_RETRIES) {
    await sleep(Math.random() * USAGE_RETRY_JITTER_MS);
    await spendUsage(payer, usd, tokens, questionId, attempt + 1);
    return;
  }
  await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer) },
    { $inc: { overUsd: usd, tokensUsed: tokens, revision: 1, ...(held && { 'holds.$[own].usd': -usd }) } },
    held ? { arrayFilters: [{ 'own.questionId': questionId }] } : {},
  );
  await settleUsage(payer);
};

// Debt is paid from whatever the payer has as soon as they have it, so it only stays while nothing can cover it
export const settleUsage = async (payer: string, attempt = 0): Promise<void> => {
  if (isIpPayer(payer)) return;
  const balance = await balanceOf(payer);
  if (balance.overUsd <= 0) return;
  const spend = spendFrom(balance, 0, new Date());
  if (spend.overUsd >= balance.overUsd) return;
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), revision: balance.revision },
    { $set: spend, $inc: { revision: 1 } },
  );
  if (modifiedCount) {
    if (spend.paygUsedUsd > balance.paygUsedUsd) {
      reportPaygUsage(payer).catch((error: unknown) => Logger.error('Reporting pay-as-you-go usage failed:', error));
    }
    return;
  }
  if (attempt < USAGE_WRITE_RETRIES) await settleUsage(payer, attempt + 1);
};

// A check's estimate is set aside while it runs, so checks running at once can't all count on the same usage
export const holdUsage = async (payer: string, questionId: string, usd: number, attempt = 0): Promise<boolean> => {
  const balance = await balanceOf(payer);
  const now = new Date();
  const others = liveHolds(balance, now).filter((hold) => hold.questionId !== questionId);
  if (remainingUsd(balance, now) - heldUsd(others) <= usd) return false;
  const stale = new Date(now.getTime() - CHECK_STALE_MS);
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    { payerHash: lookupHash(payer), holdsRevision: balance.holdsRevision || trusted({ $in: [0, null] }) },
    [
      {
        $set: {
          holds: {
            $concatArrays: [
              {
                $filter: {
                  input: { $ifNull: ['$holds', []] },
                  cond: {
                    $and: [{ $ne: ['$$this.questionId', { $literal: questionId }] }, { $gt: ['$$this.at', stale] }],
                  },
                },
              },
              [{ questionId: { $literal: questionId }, usd: { $literal: usd }, at: now }],
            ],
          },
          holdsRevision: { $add: [{ $ifNull: ['$holdsRevision', 0] }, 1] },
        },
      },
    ],
  );
  if (modifiedCount) return true;
  if (attempt >= HOLD_WRITE_RETRIES) throw new HoldRaceError();
  await sleep(Math.random() * HOLD_RETRY_JITTER_MS);
  return holdUsage(payer, questionId, usd, attempt + 1);
};

// Question ids are unique, so a hold is found without knowing who pays for it
export const renewHold = async (questionId: string): Promise<void> => {
  await UsageBalanceModel.updateMany({ 'holds.questionId': questionId }, { $set: { 'holds.$.at': new Date() } });
};

export const releaseHold = async (questionId: string): Promise<void> => {
  await UsageBalanceModel.updateMany(
    { 'holds.questionId': questionId },
    { $pull: { holds: { questionId } }, $inc: { holdsRevision: 1 } },
  );
};
