import { INVITATION_REQUIRED } from '@gtp/shared';
import type { Request, Response } from 'express';
import { type HydratedDocument, trusted } from 'mongoose';
import { ACCESS_INVITE_COOKIE, ACCESS_INVITE_MAX_AGE_MS, INVITE_ACCOUNT_PREFIX } from '@/constants';
import { clearCookie, setCookie } from '@/functions/http';
import { nameFromEmail } from '@/functions/utils';
import { AccessInviteModel, AccountModel } from '@/models';
import type { AccountDocument } from '@/types';
import { verifiedEmailFrom } from '../auth/email-code';
import { sessionAccountsOf } from '../auth/google-auth';
import { sessionEntriesFrom } from '../auth/session-cookie';
import { hashInviteToken, newInviteToken } from '../requests/invite';
import { hasOpenTeamInvite } from '../teams/invites';

interface InviteUser {
  usedBy: string | null;
  usedByEmail: string;
}

export const heldInviteFrom = (req: Request): string | null => {
  const holder = req.signedCookies?.[ACCESS_INVITE_COOKIE];
  return typeof holder === 'string' && holder ? holder : null;
};

const freshSince = (): Date => new Date(Date.now() - ACCESS_INVITE_MAX_AGE_MS);

const openInviteFilter = (token: string) => ({
  token: hashInviteToken(token),
  usedAt: null,
  createdAt: trusted({ $gt: freshSince() }),
});

const heldInviteFilter = (holder: string) => ({
  holder,
  usedAt: null,
  createdAt: trusted({ $gt: freshSince() }),
});

export const holdInvite = async (req: Request, res: Response, token: string): Promise<boolean> => {
  const holder = heldInviteFrom(req) ?? newInviteToken();
  const held = await AccessInviteModel.findOneAndUpdate(openInviteFilter(token), { $set: { holder } });
  if (!held) return false;
  setCookie(res, ACCESS_INVITE_COOKIE, holder, ACCESS_INVITE_MAX_AGE_MS, true);
  return true;
};

const isHeldInvite = async (holder: string | null): Promise<boolean> =>
  Boolean(holder && (await AccessInviteModel.exists(heldInviteFilter(holder))));

export const consumeInvite = async (token: string, user: InviteUser): Promise<boolean> =>
  Boolean(await AccessInviteModel.findOneAndUpdate(openInviteFilter(token), { $set: { ...user, usedAt: new Date() } }));

const consumeHeldInvite = async (holder: string, user: InviteUser): Promise<boolean> =>
  Boolean(
    await AccessInviteModel.findOneAndUpdate(heldInviteFilter(holder), { $set: { ...user, usedAt: new Date() } }),
  );

export const inviterOfToken = async (token: string): Promise<string | null> => {
  const invite = await AccessInviteModel.findOne({ token: hashInviteToken(token) }, { createdBy: 1 }).lean();
  if (!invite?.createdBy) return null;
  const inviter = await AccountModel.findOne({ googleSub: invite.createdBy }, { displayName: 1, email: 1 }).lean();
  return inviter ? inviter.displayName || nameFromEmail(inviter.email) : null;
};

export const emailHasAccess = async (email: string): Promise<boolean> =>
  Boolean(
    (await AccessInviteModel.exists({ usedByEmail: email })) ||
    (await AccountModel.exists({ email, accessGrantedAt: trusted({ $ne: null }) })),
  );

export const grantAccessToEmail = async (email: string): Promise<void> => {
  if (await emailHasAccess(email)) return;
  await AccessInviteModel.create({
    token: hashInviteToken(newInviteToken()),
    usedByEmail: email,
    usedAt: new Date(),
  });
  await AccountModel.updateOne({ email }, { $set: { accessGrantedAt: new Date() } });
};

export const hasGuestAccess = async (req: Request): Promise<boolean> => {
  if (!INVITATION_REQUIRED) return true;
  const email = verifiedEmailFrom(req);
  if (email && (await emailHasAccess(email))) return true;
  return isHeldInvite(heldInviteFrom(req));
};

export const grantAccessOnEmail = async (req: Request, res: Response, email: string): Promise<void> => {
  const held = heldInviteFrom(req);
  if (!held) return;
  if (!(await emailHasAccess(email))) await consumeHeldInvite(held, { usedBy: null, usedByEmail: email });
  clearCookie(res, ACCESS_INVITE_COOKIE);
};

const isInviteLinkOnly = (account: Pick<AccountDocument, 'googleSub' | 'linkedGoogleSub'>): boolean =>
  account.googleSub.startsWith(INVITE_ACCOUNT_PREFIX) && !account.linkedGoogleSub;

const signedInWithAccess = async (req: Request): Promise<boolean> =>
  (await sessionAccountsOf(sessionEntriesFrom(req))).some(
    ({ live, account }) => live && Boolean(account.accessGrantedAt) && !isInviteLinkOnly(account),
  );

export const grantAccessOnSignIn = async (
  req: Request,
  res: Response,
  account: HydratedDocument<AccountDocument>,
): Promise<boolean> => {
  const held = heldInviteFrom(req);
  if (held) clearCookie(res, ACCESS_INVITE_COOKIE);
  if (account.accessGrantedAt) return true;

  const granted =
    (await emailHasAccess(account.email)) ||
    (await signedInWithAccess(req)) ||
    (await hasOpenTeamInvite(account.email)) ||
    (held !== null && (await consumeHeldInvite(held, { usedBy: account.googleSub, usedByEmail: account.email })));
  if (granted) account.accessGrantedAt = new Date();
  return granted;
};
