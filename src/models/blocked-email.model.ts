import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { BlockedEmailDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const blockedEmailSchema = new Schema<BlockedEmailDocument>(
  {
    owner: { type: String, required: true },
    email: { ...encryptedString, required: true, lowercase: true },
    emailHash: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'blocked_emails' },
);

blockedEmailSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
blockedEmailSchema.index({ owner: 1, emailHash: 1 }, { unique: true });
blockedEmailSchema.index({ owner: 1, createdAt: -1 });

export const BlockedEmailModel = mongoose.model<BlockedEmailDocument>('BlockedEmail', blockedEmailSchema);
