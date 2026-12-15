import { profilePictureUrl } from '@/API';
import { AccountModel } from '@/models';

export const accountPictureOf = async (filter: { email: string } | { googleSub: string }): Promise<string | null> => {
  const account = await AccountModel.findOne(filter, { picture: 1 });
  return account?.picture ? profilePictureUrl(account.picture) : null;
};
