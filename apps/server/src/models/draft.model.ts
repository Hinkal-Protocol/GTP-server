import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { DraftDocument } from '@/types';
import { encryptedJson, encryptedString } from '@/functions/crypto/encryption';

const draftSchema = new Schema<DraftDocument>(
  {
    owner: { type: String, required: true },
    draftId: { type: String, required: true },
    title: { ...encryptedString, default: '' },
    chat: { ...encryptedJson, required: true },
    requesterEmail: { ...encryptedString, default: '', lowercase: true },
    subjectEmail: { ...encryptedString, lowercase: true },
    subjectEmailHash: { type: String },
    teamId: { type: String, default: null },
    revision: { type: Number, default: 0 },
    updatedAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'drafts' },
);

draftSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
draftSchema.index({ owner: 1, draftId: 1 }, { unique: true });
draftSchema.index({ owner: 1, updatedAt: -1 });

export const DraftModel = mongoose.model<DraftDocument>('Draft', draftSchema);
