import { randomUUID } from 'node:crypto';
import { DEPLOYMENT_MODE } from '@gtp/shared';
import type { HydratedDocument } from 'mongoose';
import { INVITE_ACCOUNT_PREFIX, MONGO_DUPLICATE_KEY } from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { AccountModel } from '@/models';
import type { AccountDocument } from '@/types';

const existingAccount = (emailHash: string) =>
  AccountModel.findOneAndUpdate({ emailHash }, { $addToSet: { deployments: DEPLOYMENT_MODE } }, { new: true });

export const inviteeAccount = async (email: string): Promise<HydratedDocument<AccountDocument>> => {
  const emailHash = lookupHash(email);
  const found = await existingAccount(emailHash);
  if (found) return found;
  try {
    return await AccountModel.create({
      googleSub: `${INVITE_ACCOUNT_PREFIX}${randomUUID()}`,
      email,
      emailHash,
      deployments: [DEPLOYMENT_MODE],
    });
  } catch (error) {
    const raced = (error as { code?: number })?.code === MONGO_DUPLICATE_KEY && (await existingAccount(emailHash));
    if (!raced) throw error;
    return raced;
  }
};
