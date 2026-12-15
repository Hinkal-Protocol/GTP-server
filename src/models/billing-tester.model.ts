import mongoose, { Schema } from 'mongoose';
import type { BillingTesterDocument } from '@/types';

const billingTesterSchema = new Schema<BillingTesterDocument>(
  {
    email: { type: String, required: true, lowercase: true, unique: true },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'billing_testers' },
);

export const BillingTesterModel = mongoose.model<BillingTesterDocument>('BillingTester', billingTesterSchema);
