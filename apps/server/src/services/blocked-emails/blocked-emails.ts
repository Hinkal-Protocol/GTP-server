import { BLOCKED_EMAILS_MAX } from '@gtp/shared';
import { BLOCKED_EMAIL_ERRORS, BLOCKED_RECIPIENT } from '@/constants';
import { hmacText, lookupHash } from '@/functions/crypto/encryption';
import { undeliverableReason } from '@/functions/mail';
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
    (await AccountModel.findOne({ emailHash: lookupHash(subjectEmail) }, { googleSub: 1 }).lean())?.googleSub;
  if (!owner) return false;
  return Boolean(await BlockedEmailModel.exists(blockedEmailMatch(owner, requesterEmail)));
};

export const recipientRefusal = async (
  email: string,
  askerEmail: string | null,
): Promise<{ reason: string | null; blocked: boolean }> => {
  const undeliverable = await undeliverableReason(email);
  if (undeliverable || !askerEmail) return { reason: undeliverable, blocked: false };
  const blocked = await isBlockedBy(askerEmail, { subjectEmail: email });
  return { reason: blocked ? BLOCKED_RECIPIENT(normalized(email)) : null, blocked };
};
