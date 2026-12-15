import mongoose, { Schema } from 'mongoose';
import type { AccessInviteDocument } from '@/types';

const accessInviteSchema = new Schema<AccessInviteDocument>(
  {
    token: { type: String, required: true, unique: true },
    createdBy: { type: String, default: null },
    holder: { type: String, default: null, index: true },
    usedBy: { type: String, default: null },
    usedByEmail: { type: String, default: null, lowercase: true, index: true },
    usedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'access_invites' },
);

export const AccessInviteModel = mongoose.model<AccessInviteDocument>('AccessInvite', accessInviteSchema);
