import mongoose, { Schema } from 'mongoose';
import type { EmailCodeDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const emailCodeSchema = new Schema<EmailCodeDocument>(
  {
    email: { ...encryptedString, required: true, lowercase: true },
    emailHash: { type: String, required: true, unique: true },
    codeHash: { type: String, default: '' }, // cleared once the code is used
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    lastSentAt: { type: Date, required: true },
    sends: { type: Number, default: 0 }, // codes sent since windowStartedAt
    windowStartedAt: { type: Date, required: true },
    purgeAt: { type: Date, required: true },
  },
  { collection: 'email_codes' },
);

emailCodeSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const EmailCodeModel = mongoose.model<EmailCodeDocument>('EmailCode', emailCodeSchema);
