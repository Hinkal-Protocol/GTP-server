import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { WaitlistDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const waitlistSchema = new Schema<WaitlistDocument>(
  {
    email: { type: String, required: true, unique: true, lowercase: true },
    createdAt: { type: Date, default: Date.now },
    invitedAt: { type: Date, default: null },
    intent: { type: String, default: null },
    intentNote: { ...encryptedString, default: '' },
  },
  { collection: 'waitlist' },
);

waitlistSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });

export const WaitlistModel = mongoose.model<WaitlistDocument>('Waitlist', waitlistSchema);
