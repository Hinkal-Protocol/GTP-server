import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import type { RequestFileDocument } from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const requestFileSchema = new Schema<RequestFileDocument>(
  {
    fileId: { type: String, required: true, unique: true },
    name: { ...encryptedString, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    owner: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'request_files' },
);

requestFileSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });

export const RequestFileModel = mongoose.model<RequestFileDocument>('RequestFile', requestFileSchema);
