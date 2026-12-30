import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import { DEPLOYMENT_MODE, FEEDBACK_KIND, FEEDBACK_RATING } from '@gtp/shared';
import type { FeedbackDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';
import { chatTurnSchema } from './request.model';

const feedbackSchema = new Schema<FeedbackDocument>(
  {
    byHash: { type: String, required: true },
    email: { ...encryptedString, default: null, lowercase: true },
    kind: { type: String, enum: Object.values(FEEDBACK_KIND), required: true },
    target: { type: String, required: true },
    text: { ...encryptedString, required: true },
    textHash: { type: String, required: true },
    rating: { type: String, enum: Object.values(FEEDBACK_RATING), required: true },
    note: { ...encryptedString, default: '' },
    chat: { type: [chatTurnSchema], default: [] },
    deployment: { type: String, default: DEPLOYMENT_MODE },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { collection: 'feedback' },
);

feedbackSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
feedbackSchema.index({ byHash: 1, kind: 1, target: 1, textHash: 1 }, { unique: true });
feedbackSchema.index({ rating: 1, updatedAt: -1 });

export const FeedbackModel = mongoose.model<FeedbackDocument>('Feedback', feedbackSchema);
