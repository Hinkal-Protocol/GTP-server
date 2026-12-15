import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { PeopleCheckDocument } from '@/types';
import { encryptedJson } from '@/functions/crypto/encryption';

const peopleCheckSchema = new Schema<PeopleCheckDocument>(
  {
    key: { type: String, required: true, unique: true },
    status: { type: String, enum: ['found', 'not_found'], required: true },
    profile: { ...encryptedJson, default: null },
    checkedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: 'people_checks' },
);

peopleCheckSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
peopleCheckSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PeopleCheckModel = mongoose.model<PeopleCheckDocument>('PeopleCheck', peopleCheckSchema);
