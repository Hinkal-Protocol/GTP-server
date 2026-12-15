import mongoose, { Schema } from 'mongoose';
import type { PeopleCheckDocument } from '@/types';

const peopleCheckSchema = new Schema<PeopleCheckDocument>(
  {
    key: { type: String, required: true, unique: true },
    status: { type: String, enum: ['found', 'not_found'], required: true },
    profile: {
      type: new Schema(
        {
          title: String,
          company: String,
          companyDomain: String,
          history: {
            type: [{ title: String, organization: String, domain: String, from: String, to: String, _id: false }],
            default: [],
          },
        },
        { _id: false },
      ),
      default: null,
    },
    checkedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: 'people_checks' },
);

peopleCheckSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PeopleCheckModel = mongoose.model<PeopleCheckDocument>('PeopleCheck', peopleCheckSchema);
