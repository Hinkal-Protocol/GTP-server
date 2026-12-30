import { PAYG_METER_DECIMALS, PAYG_METER_EVENT, STRIPE_METER_EVENT_SENT, USAGE_WRITE_RETRIES } from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { UsageBalanceModel } from '@/models';
import type { StoredUsageBalance } from '@/types';
import { stripe } from './stripe';

export const reportPaygUsage = async (payer: string, attempt = 0): Promise<void> => {
  const balance = await UsageBalanceModel.findOne({ payerHash: lookupHash(payer) }).lean<StoredUsageBalance>();
  if (!balance?.stripeCustomerId || !balance.paygSubscriptionId) return;
  const { paygSubscriptionId, paygPeriodStart = null } = balance;
  const used = balance.paygUsedUsd ?? 0;
  const reportedBefore = balance.paygReportedUsd ?? 0;
  const unreported = used - reportedBefore;
  if (unreported <= 0) return;
  const { modifiedCount } = await UsageBalanceModel.updateOne(
    {
      payerHash: lookupHash(payer),
      paygSubscriptionId,
      paygPeriodStart,
      paygReportedUsd: balance.paygReportedUsd ?? null,
    },
    { $set: { paygReportedUsd: used } },
  );
  if (!modifiedCount) {
    if (attempt < USAGE_WRITE_RETRIES) await reportPaygUsage(payer, attempt + 1);
    return;
  }
  try {
    await stripe.billing.meterEvents.create({
      event_name: PAYG_METER_EVENT,
      payload: {
        stripe_customer_id: balance.stripeCustomerId,
        value: unreported.toFixed(PAYG_METER_DECIMALS),
      },
      identifier: `${paygSubscriptionId}-${paygPeriodStart?.getTime() ?? 0}-${reportedBefore.toFixed(PAYG_METER_DECIMALS)}`,
    });
  } catch (error) {
    if (error instanceof Error && STRIPE_METER_EVENT_SENT.test(error.message)) return;
    await UsageBalanceModel.updateOne(
      { payerHash: lookupHash(payer), paygSubscriptionId, paygPeriodStart },
      { $inc: { paygReportedUsd: -unreported } },
    ).catch((rollbackError: unknown) =>
      Logger.error(`Rolling back $${unreported} reported for ${paygSubscriptionId} failed:`, rollbackError),
    );
    throw error;
  }
};
