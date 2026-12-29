import { BILLING_TESTERS_ONLY } from '@/constants';
import { BillingTesterModel } from '@/models';

export const canPay = async (email: string): Promise<boolean> =>
  !BILLING_TESTERS_ONLY || Boolean(await BillingTesterModel.exists({ email: email.toLowerCase() }));

export const listBillingTesters = async (): Promise<string[]> => {
  const testers = await BillingTesterModel.find({}, { _id: 0, email: 1 }).sort({ createdAt: -1 }).lean();
  return testers.map(({ email }) => email);
};

export const setBillingTester = async (email: string, allowed: boolean): Promise<void> => {
  if (!allowed) {
    await BillingTesterModel.deleteOne({ email });
    return;
  }
  await BillingTesterModel.updateOne({ email }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
};
