import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { SavedQuestionDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const savedQuestionSchema = new Schema<SavedQuestionDocument>(
  {
    owner: { type: String, required: true },
    text: { ...encryptedString, required: true },
    textHash: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'saved_questions' },
);

savedQuestionSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
savedQuestionSchema.index({ owner: 1, textHash: 1 }, { unique: true });
savedQuestionSchema.index({ owner: 1, createdAt: -1 });

export const SavedQuestionModel = mongoose.model<SavedQuestionDocument>('SavedQuestion', savedQuestionSchema);
