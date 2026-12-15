import mongoose, { Schema } from 'mongoose';
import { GEMINI_TOKEN_KEYS } from '@/constants';
import type { GeminiUsageDocument } from '@/types';

const geminiUsageSchema = new Schema<GeminiUsageDocument>(
  {
    by: { type: String, required: true },
    feature: { type: String, required: true },
    questionId: { type: String, default: null },
    tokens: Object.fromEntries(GEMINI_TOKEN_KEYS.map((key) => [key, { type: Number, default: 0 }])),
    details: { type: Schema.Types.Mixed, default: undefined },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'gemini_usage' },
);

export const GeminiUsageModel = mongoose.model<GeminiUsageDocument>('GeminiUsage', geminiUsageSchema);
