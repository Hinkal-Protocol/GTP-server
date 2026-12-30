import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { TeamDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const teamSchema = new Schema<TeamDocument>(
  {
    teamId: { type: String, required: true, unique: true },
    name: { ...encryptedString, required: true },
    picture: { type: String, default: null },
    ownerSub: { type: String, required: true, index: true },
    ownerEmail: { ...encryptedString, required: true, lowercase: true },
    activatedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'teams' },
);

teamSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });

export const TeamModel = mongoose.model<TeamDocument>('Team', teamSchema);
