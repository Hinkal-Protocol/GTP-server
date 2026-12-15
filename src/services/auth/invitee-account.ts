import { randomUUID } from 'node:crypto';
import type { HydratedDocument } from 'mongoose';
import { INVITE_ACCOUNT_PREFIX, MONGO_DUPLICATE_KEY } from '@/constants';
import { AccountModel } from '@/models';
import type { AccountDocument } from '@/types';

export const inviteeAccount = async (email: string): Promise<HydratedDocument<AccountDocument>> => {
  const found = await AccountModel.findOne({ email });
  if (found) return found;
  try {
    return await AccountModel.create({ googleSub: `${INVITE_ACCOUNT_PREFIX}${randomUUID()}`, email });
  } catch (error) {
    const raced = (error as { code?: number })?.code === MONGO_DUPLICATE_KEY && (await AccountModel.findOne({ email }));
    if (!raced) throw error;
    return raced;
  }
};
