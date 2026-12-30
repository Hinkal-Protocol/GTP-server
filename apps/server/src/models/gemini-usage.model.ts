import { DEPLOYMENT_MODE } from '@gtp/shared';
import mongoose, { Schema } from 'mongoose';
import { GEMINI_TOKEN_KEYS } from '@/constants';
import type { GeminiUsageDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const geminiUsageSchema = new Schema<GeminiUsageDocument>(
  {
    by: { ...encryptedString, required: true },
    byHash: { type: String, required: true },
    feature: { type: String, required: true },
    questionId: { type: String, default: null },
    tokens: Object.fromEntries(GEMINI_TOKEN_KEYS.map((key) => [key, { type: Number, default: 0 }])),
    details: { type: Schema.Types.Mixed, default: undefined },
    deployment: { type: String, default: DEPLOYMENT_MODE },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'gemini_usage' },
);

geminiUsageSchema.index({ byHash: 1, createdAt: -1, deployment: 1 });

export const GeminiUsageModel = mongoose.model<GeminiUsageDocument>('GeminiUsage', geminiUsageSchema);
