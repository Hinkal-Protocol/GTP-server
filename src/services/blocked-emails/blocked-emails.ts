import { BLOCKED_EMAILS_MAX } from '@gtp/shared';
import { BLOCKED_EMAIL_ERRORS } from '@/constants';
import { hmacText } from '@/functions/crypto/encryption';
import { AccountModel, BlockedEmailModel } from '@/models';
import { declineOpenFrom } from '@/services/requests/hide-chat';
import type { AccountDocument } from '@/types';

const normalized = (email: string): string => email.trim().toLowerCase();

export const blockedEmailMatch = (owner: string, email: string) => ({
  owner,
  emailHash: hmacText(`${owner}:${normalized(email)}`),
});

export const blockRefusal = async (
  account: Pick<AccountDocument, 'googleSub' | 'email'>,
  email: string,
): Promise<string | null> => {
  const { googleSub: owner } = account;
  const blocked = normalized(email);
  if (blocked === normalized(account.email)) return BLOCKED_EMAIL_ERRORS.self;
  const exists = await BlockedEmailModel.exists(blockedEmailMatch(owner, blocked));
  if (!exists && (await BlockedEmailModel.countDocuments({ owner })) >= BLOCKED_EMAILS_MAX) {
    return BLOCKED_EMAIL_ERRORS.full;
  }
  return null;
};

export const blockEmail = async (
  account: Pick<AccountDocument, 'googleSub' | 'email'>,
  email: string,
): Promise<string | null> => {
  const refused = await blockRefusal(account, email);
  if (refused) return refused;
  const { googleSub: owner } = account;
  const blocked = normalized(email);
  await BlockedEmailModel.updateOne(
    blockedEmailMatch(owner, blocked),
    { $setOnInsert: { email: blocked, createdAt: new Date() } },
    { upsert: true },
  );
  await declineOpenFrom(account, blocked);
  return null;
};

export const isBlockedBy = async (
  requesterEmail: string,
  { subjectEmail, subjectGoogleSub }: { subjectEmail: string; subjectGoogleSub?: string | null },
): Promise<boolean> => {
  const owner =
    subjectGoogleSub ||
    (await AccountModel.findOne({ email: normalized(subjectEmail) }, { googleSub: 1 }).lean())?.googleSub;
  if (!owner) return false;
  return Boolean(await BlockedEmailModel.exists(blockedEmailMatch(owner, requesterEmail)));
};
