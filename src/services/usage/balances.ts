import { FREE_GRANT_USD, IP_USAGE_WINDOW_MS, USAGE_WRITE_RETRIES } from '@/constants';
import { Logger } from '@/functions/utils';
import { UsageBalanceModel } from '@/models';
import { reportPaygUsage } from '@/services/billing/meter';
import type { StoredUsageBalance, UsageBalanceDocument } from '@/types';
import { isIpPayer, isTeamPayer, spendFrom } from './spend';

const startingBalance = (payer: string) => ({
  payer,
  freeUsd: isIpPayer(payer) || isTeamPayer(payer) ? 0 : FREE_GRANT_USD,
});

const withDefaults = (balance: StoredUsageBalance): UsageBalanceDocument => ({
  ...balance,
  carriedPlan: balance.carriedPlan ?? null,
  carriedUsd: balance.carriedUsd ?? 0,
  carriedUsedUsd: balance.carriedUsedUsd ?? 0,
  giftedUsd: balance.giftedUsd ?? 0,
  giftedUsedUsd: balance.giftedUsedUsd ?? 0,
  paygSubscriptionId: balance.paygSubscriptionId ?? null,
  paygStatus: balance.paygStatus ?? null,
  paygLimitUsd: balance.paygLimitUsd ?? null,
  paygPeriodStart: balance.paygPeriodStart ?? null,
  paygPeriodEnd: balance.paygPeriodEnd ?? null,
  paygUsedUsd: balance.paygUsedUsd ?? 0,
  paygReportedUsd: balance.paygReportedUsd ?? 0,
});

export const peekBalance = async (payer: string): Promise<UsageBalanceDocument> => {
  const balance = await UsageBalanceModel.findOne({ payer }).lean<StoredUsageBalance>();
  return balance
    ? withDefaults(balance)
    : new UsageBalanceModel(startingBalance(payer)).toObject<UsageBalanceDocument>();
};

export const usageRevisionOf = async (payer: string): Promise<number> =>
  (await UsageBalanceModel.findOne({ payer }, { revision: 1 }).lean<Pick<UsageBalanceDocument, 'revision'>>())
    ?.revision ?? 0;

export const balanceOf = async (payer: string): Promise<UsageBalanceDocument> => {
  const balance = await UsageBalanceModel.findOneAndUpdate(
    { payer },
    { $setOnInsert: startingBalance(payer) },
    { upsert: true, new: true },
  ).lean<StoredUsageBalance>();
  if (!balance) throw new Error(`No usage balance for ${payer}`);
  return withDefaults(balance);
};

export const spendUsage = async (payer: string, usd: number, tokens: number, attempt = 0): Promise<void> => {
  const balance = await balanceOf(payer);
  const now = new Date();
  const expiry = isIpPayer(payer) ? { expiresAt: new Date(now.getTime() + IP_USAGE_WINDOW_MS) } : {};
  const spend = spendFrom(balance, usd, now);
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    { payer, revision: balance.revision },
    { $set: { ...spend, ...expiry }, $inc: { revision: 1, tokensUsed: tokens } },
  );
  if (modifiedCount) {
    if (spend.paygUsedUsd > balance.paygUsedUsd) {
      reportPaygUsage(payer).catch((error: unknown) => Logger.error('Reporting pay-as-you-go usage failed:', error));
    }
    return;
  }
  if (attempt < USAGE_WRITE_RETRIES) {
    await spendUsage(payer, usd, tokens, attempt + 1);
    return;
  }
  // The next spend takes this debt from the payer's wallets
  await UsageBalanceModel.updateOne({ payer }, { $inc: { overUsd: usd, tokensUsed: tokens, revision: 1 } });
};
