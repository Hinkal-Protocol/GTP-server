import {
  EMAIL_PATTERN,
  type InvitableTeamRole,
  type PendingTeamInvite,
  TEAM_INVITES_PER_SEND,
  TEAM_MEMBER_STATUS,
  TEAM_ROLE,
  type TeamInviteInput,
  type TeamInviteOpened,
} from '@gtp/shared';
import { trusted } from 'mongoose';
import { profilePictureUrl } from '@/API';
import {
  MILLISECONDS_PER_DAY,
  MONGO_DUPLICATE_KEY,
  TEAM_ERRORS,
  TEAM_INVITE_MAX_AGE_MS,
  TEAM_INVITES_PER_DAY,
  TEAM_RESEND_COOLDOWN_MS,
} from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { undeliverableReason } from '@/functions/mail';
import { TeamMemberModel } from '@/models';
import { hashInviteToken, newInviteToken } from '@/services/requests/invite';
import type { AccountDocument, CleanInvite, Inviter, TeamDocument, TeamMemberDocument } from '@/types';
import { sendTeamInviteEmail } from './notifications';
import { activeMember, liveTeam } from './teams';

const INVITABLE_ROLES: string[] = [TEAM_ROLE.admin, TEAM_ROLE.member];

export const isInvitableRole = (role: unknown): role is InvitableTeamRole =>
  typeof role === 'string' && INVITABLE_ROLES.includes(role);

const cleanInvite = (input: Partial<TeamInviteInput> | null | undefined): CleanInvite | string => {
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!EMAIL_PATTERN.test(email)) return TEAM_ERRORS.inviteEmail;
  if (!isInvitableRole(input?.role)) return TEAM_ERRORS.inviteRole;
  return { email, role: input.role };
};

export const cleanInvites = (inputs: unknown): CleanInvite[] | string => {
  if (!Array.isArray(inputs) || !inputs.length) return TEAM_ERRORS.invitesRequired;
  if (inputs.length > TEAM_INVITES_PER_SEND) return TEAM_ERRORS.invitesTooMany;
  const cleaned = inputs.map((input) => cleanInvite(input as Partial<TeamInviteInput>));
  const failed = cleaned.find((invite): invite is string => typeof invite === 'string');
  if (failed) return failed;
  const invites = cleaned as CleanInvite[];
  const emails = invites.map(({ email }) => email);
  if (new Set(emails).size !== emails.length) return TEAM_ERRORS.inviteTwice;
  return invites;
};

const freshSince = (): Date => new Date(Date.now() - TEAM_INVITE_MAX_AGE_MS);

const mailInvite = (team: TeamDocument, inviter: Inviter, invite: CleanInvite, token: string): Promise<boolean> =>
  sendTeamInviteEmail({
    to: invite.email,
    teamName: team.name,
    inviterName: inviter.name,
    inviterEmail: inviter.email,
    token,
  });

// Every invite sends an email, so a team gets a daily allowance and a resend has to wait a little.
export const inviteThrottle = async (teamId: string, count: number): Promise<string | null> => {
  const today = await TeamMemberModel.countDocuments({
    teamId,
    invitedAt: trusted({ $gt: new Date(Date.now() - MILLISECONDS_PER_DAY) }),
  });
  return today + count > TEAM_INVITES_PER_DAY ? TEAM_ERRORS.invitesToday : null;
};

export const resendThrottle = (member: TeamMemberDocument): string | null =>
  member.invitedAt && Date.now() - member.invitedAt.getTime() < TEAM_RESEND_COOLDOWN_MS ? TEAM_ERRORS.resendSoon : null;

export const undeliverableInvite = async (invites: CleanInvite[]): Promise<string | null> => {
  const reasons = await Promise.all(invites.map(({ email }) => undeliverableReason(email)));
  return reasons.find(Boolean) ?? null;
};

export const inviteRefusal = async (teamId: string, invites: CleanInvite[]): Promise<string | null> => {
  const emails = invites.map(({ email }) => email);
  const taken = await TeamMemberModel.find(
    { emailHash: trusted({ $in: emails.map(lookupHash) }), removedAt: null },
    { teamId: 1, email: 1, status: 1 },
  ).lean<TeamMemberDocument[]>();
  const here = taken.find((member) => member.teamId === teamId);
  if (here) {
    return here.status === TEAM_MEMBER_STATUS.invited
      ? TEAM_ERRORS.alreadyInvited(here.email)
      : TEAM_ERRORS.alreadyMember(here.email);
  }
  const elsewhere = taken.find((member) => member.status === TEAM_MEMBER_STATUS.joined);
  return elsewhere ? TEAM_ERRORS.onAnotherTeam(elsewhere.email) : null;
};

export const inviteMembers = async (team: TeamDocument, inviter: Inviter, invites: CleanInvite[]): Promise<void> => {
  for (const invite of invites) {
    const token = newInviteToken();
    await TeamMemberModel.create({
      teamId: team.teamId,
      email: invite.email,
      emailHash: lookupHash(invite.email),
      role: invite.role,
      status: TEAM_MEMBER_STATUS.invited,
      inviteTokenHash: hashInviteToken(token),
      invitedBy: inviter.email,
      invitedAt: new Date(),
    });
    await mailInvite(team, inviter, invite, token);
  }
};

export const resendInvite = async (team: TeamDocument, inviter: Inviter, member: TeamMemberDocument): Promise<void> => {
  const token = newInviteToken();
  await TeamMemberModel.updateOne(
    { teamId: team.teamId, emailHash: lookupHash(member.email), status: TEAM_MEMBER_STATUS.invited, removedAt: null },
    { $set: { inviteTokenHash: hashInviteToken(token), invitedAt: new Date(), invitedBy: inviter.email } },
  );
  await mailInvite(team, inviter, { email: member.email, role: TEAM_ROLE.member }, token);
};

const openInviteOf = (token: string) =>
  TeamMemberModel.findOne({
    inviteTokenHash: hashInviteToken(token),
    status: TEAM_MEMBER_STATUS.invited,
    removedAt: null,
    invitedAt: trusted({ $gt: freshSince() }),
  }).lean<TeamMemberDocument>();

export const openTeamInvite = async (token: string): Promise<TeamInviteOpened | null> => {
  const invite = token ? await openInviteOf(token) : null;
  const team = invite ? await liveTeam(invite.teamId) : null;
  return invite && team ? { teamName: team.name, email: invite.email } : null;
};

const openInvitesFor = (email: string, teamId?: string) =>
  TeamMemberModel.find({
    ...(teamId && { teamId }),
    emailHash: lookupHash(email),
    status: TEAM_MEMBER_STATUS.invited,
    removedAt: null,
    invitedAt: trusted({ $gt: freshSince() }),
  }).lean<TeamMemberDocument[]>();

// A signed-in Google account proves the invited email as well as the emailed link does.
export const pendingInvitesFor = async (account: AccountDocument): Promise<PendingTeamInvite[]> => {
  if (await TeamMemberModel.exists({ googleSub: account.googleSub, ...activeMember })) return [];
  const invites = await openInvitesFor(account.email);
  const teams = await Promise.all(invites.map((invite) => liveTeam(invite.teamId)));
  return invites.flatMap((invite, index) => {
    const team = teams[index];
    return team
      ? [
          {
            teamId: team.teamId,
            teamName: team.name,
            teamPicture: team.picture ? profilePictureUrl(team.picture) : null,
            invitedBy: invite.invitedBy,
          },
        ]
      : [];
  });
};

export const declineInvite = async (teamId: string, account: AccountDocument): Promise<boolean> => {
  const declined = await TeamMemberModel.updateOne(
    { teamId, emailHash: lookupHash(account.email), status: TEAM_MEMBER_STATUS.invited, removedAt: null },
    { $set: { removedAt: new Date(), inviteTokenHash: null } },
  );
  return declined.modifiedCount > 0;
};

export const acceptInvite = async (
  teamId: string,
  account: AccountDocument,
): Promise<{ team: TeamDocument } | { error: string }> => {
  const [invite] = await openInvitesFor(account.email, teamId);
  return joinInvite(invite ?? null, account);
};

export const joinTeam = async (
  token: string,
  account: AccountDocument,
): Promise<{ team: TeamDocument } | { error: string }> => joinInvite(token ? await openInviteOf(token) : null, account);

const joinInvite = async (
  invite: TeamMemberDocument | null,
  account: AccountDocument,
): Promise<{ team: TeamDocument } | { error: string }> => {
  const team = invite ? await liveTeam(invite.teamId) : null;
  if (!invite || !team) return { error: TEAM_ERRORS.inviteInvalid };
  if (invite.email !== account.email.toLowerCase()) return { error: TEAM_ERRORS.inviteWrongAccount(invite.email) };
  if (await TeamMemberModel.exists({ googleSub: account.googleSub, ...activeMember })) {
    return { error: TEAM_ERRORS.alreadyOnTeam };
  }
  const joined = await TeamMemberModel.updateOne(
    { teamId: invite.teamId, emailHash: lookupHash(invite.email), status: TEAM_MEMBER_STATUS.invited, removedAt: null },
    {
      $set: {
        status: TEAM_MEMBER_STATUS.joined,
        googleSub: account.googleSub,
        joinedAt: new Date(),
        inviteTokenHash: null,
      },
    },
  ).catch((error: { code?: number }) => {
    if (error?.code === MONGO_DUPLICATE_KEY) return null;
    throw error;
  });
  if (!joined) return { error: TEAM_ERRORS.alreadyOnTeam };
  if (!joined.modifiedCount) return { error: TEAM_ERRORS.inviteInvalid };
  return { team };
};
