import { IS_PRODUCTION } from '@gtp/shared';
import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { UsageBalanceDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const usageBalanceSchema = new Schema<UsageBalanceDocument>(
  {
    payer: { ...encryptedString, required: true },
    payerHash: { type: String, required: true, unique: true },
    plan: { type: String, default: null },
    periodStart: { type: Date, default: null },
    periodEnd: { type: Date, default: null },
    monthlyUsd: { type: Number, default: 0 },
    monthlyUsedUsd: { type: Number, default: 0 },
    giftedUsd: { type: Number, default: 0 },
    giftedUsedUsd: { type: Number, default: 0 },
    freeUsd: { type: Number, default: 0 },
    freeUsedUsd: { type: Number, default: 0 },
    overUsd: { type: Number, default: 0 },
    buckets: {
      type: [{ _id: false, at: { type: Date, required: true }, usd: { type: Number, default: 0 } }],
      default: [],
    },
    holds: {
      type: [
        {
          _id: false,
          questionId: { type: String, required: true },
          usd: { type: Number, default: 0 },
          at: { type: Date, required: true },
        },
      ],
      default: [],
    },
    holdsRevision: { type: Number, default: 0 },
    tokensUsed: { type: Number, default: 0 },
    stripeCustomerId: { type: String, default: null },
    subscriptionId: { type: String, default: null },
    status: { type: String, default: null },
    cancelsAt: { type: Date, default: null },
    scheduledPlan: { type: String, default: null },
    earlyStartTried: { type: Boolean, default: false },
    switchClaimedUntil: { type: Date, default: null },
    paygSubscriptionId: { type: String, default: null },
    paygStatus: { type: String, default: null },
    paygLimitUsd: { type: Number, default: null },
    paygPeriodStart: { type: Date, default: null },
    paygPeriodEnd: { type: Date, default: null },
    paygUsedUsd: { type: Number, default: 0 },
    paygReportedUsd: { type: Number, default: 0 },
    revision: { type: Number, default: 0 },
    expiresAt: { type: Date, default: null },
  },
  { collection: IS_PRODUCTION ? 'usage_balances' : 'staging_usage_balances', timestamps: true },
);

usageBalanceSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
// Only anonymous balances get expiresAt; a null one never expires
usageBalanceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
usageBalanceSchema.index({ 'holds.questionId': 1 });

export const UsageBalanceModel = mongoose.model<UsageBalanceDocument>('UsageBalance', usageBalanceSchema);
