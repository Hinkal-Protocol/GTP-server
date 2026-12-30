import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { AccountDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const accountSchema = new Schema<AccountDocument>(
  {
    googleSub: { type: String, required: true, unique: true },
    linkedGoogleSub: { type: String, unique: true, sparse: true },
    email: { ...encryptedString, required: true, lowercase: true },
    emailHash: { type: String, required: true, unique: true },
    displayName: { type: String, default: '' },
    avatarUrl: { type: String, default: null },
    signedOutAt: { type: Date, default: null },
    askerProfile: { ...encryptedString, default: '' },
    character: {
      type: new Schema({ shape: Number, colour: Number, face: Number }, { _id: false }),
      default: null,
    },
    picture: { type: String, default: null },
    deployments: { type: [String], default: [] },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'accounts' },
);

accountSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });

export const AccountModel = mongoose.model<AccountDocument>('Account', accountSchema);
