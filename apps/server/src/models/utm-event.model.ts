import { DEPLOYMENT_MODE } from '@gtp/shared';
import mongoose, { Schema } from 'mongoose';
import { UTM_EVENT, UTM_EVENT_VALUES } from '@/constants';
import type { UtmEventDocument } from '@/types';

const utmEventSchema = new Schema<UtmEventDocument>(
  {
    visitId: { type: String, required: true },
    utmSource: { type: String, required: true },
    event: { type: String, enum: UTM_EVENT_VALUES, required: true },
    emailHash: { type: String, default: null },
    questionCount: { type: Number, default: 0 },
    paidUsd: { type: Number, default: 0 },
    refId: { type: String, default: null },
    deployment: { type: String, default: DEPLOYMENT_MODE },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'utm_events' },
);

utmEventSchema.index({ createdAt: 1, utmSource: 1 });
utmEventSchema.index({ visitId: 1, event: 1 });
utmEventSchema.index(
  { emailHash: 1, event: 1 },
  { unique: true, partialFilterExpression: { event: UTM_EVENT.signIn } },
);
utmEventSchema.index({ event: 1, refId: 1 }, { unique: true, partialFilterExpression: { refId: { $type: 'string' } } });

export const UtmEventModel = mongoose.model<UtmEventDocument>('UtmEvent', utmEventSchema);
