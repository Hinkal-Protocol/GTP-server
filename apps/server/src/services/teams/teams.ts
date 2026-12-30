import { randomUUID } from 'node:crypto';
import { PUBLIC_EMAIL_DOMAINS, type Team, TEAM_MEMBER_STATUS, TEAM_ROLE, type TeamRole } from '@gtp/shared';
import { trusted } from 'mongoose';
import { profilePictureUrl } from '@/API';
import { MONGO_DUPLICATE_KEY, PERSONAL_TEAM_SUFFIX, TEAM_ID_LENGTH, TEAM_ID_PREFIX } from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { Logger, nameFromEmail } from '@/functions/utils';
import { AccountModel, TeamMemberModel, TeamModel } from '@/models';
import { cancelSubscription } from '@/services/billing/stripe';
import { peekBalance } from '@/services/usage/balances';
import { planUsable, teamPayer } from '@/services/usage/spend';
import type { AccountDocument, TeamDocument, TeamMemberDocument } from '@/types';

type Person = Pick<AccountDocument, 'email' | 'googleSub'>;

export const newTeamId = (): string => `${TEAM_ID_PREFIX}${randomUUID().replace(/-/g, '').slice(0, TEAM_ID_LENGTH)}`;

export const isAdminRole = (role: TeamRole): boolean => role === TEAM_ROLE.owner || role === TEAM_ROLE.admin;

export const firstTeamName = (email: string): string => {
  const [local = '', domain = ''] = email.toLowerCase().split('@');
  const [company = ''] = domain.split('.');
  if (company && !PUBLIC_EMAIL_DOMAINS.test(company)) return company.charAt(0).toUpperCase() + company.slice(1);
  const [first = ''] = local.split(/[._-]+/);
  return `${first.charAt(0).toUpperCase()}${first.slice(1)}${PERSONAL_TEAM_SUFFIX}`;
};

export const activeMember = { status: TEAM_MEMBER_STATUS.joined, removedAt: null };

export const memberOf = (teamId: string, googleSub: string) =>
  TeamMemberModel.findOne({ teamId, googleSub, ...activeMember }).lean<TeamMemberDocument>();

export const membershipOf = (person: Person) =>
  TeamMemberModel.findOne({ googleSub: person.googleSub, ...activeMember }).lean<TeamMemberDocument>();

export const liveTeam = (teamId: string) =>
  TeamModel.findOne({ teamId, deletedAt: null, activatedAt: trusted({ $ne: null }) }).lean<TeamDocument>();

export const pendingTeamOf = (person: Person) =>
  TeamModel.findOne({ ownerSub: person.googleSub, deletedAt: null, activatedAt: null }).lean<TeamDocument>();

export const restorableTeamOf = async (person: Person) => {
  const team = await TeamModel.findOne({
    ownerSub: person.googleSub,
    deletedAt: trusted({ $ne: null }),
    activatedAt: trusted({ $ne: null }),
  })
    .sort({ deletedAt: -1 })
    .lean<TeamDocument>();
  if (!team) return null;
  const balance = await peekBalance(teamPayer(team.teamId));
  const now = new Date();
  const { subscriptionId, periodEnd } = balance;
  if (!subscriptionId || !periodEnd || periodEnd <= now || !planUsable(balance, now)) return null;
  return { team, subscriptionId, paidUntil: periodEnd };
};

export const teamIsActive = async (teamId: string): Promise<boolean> =>
  planUsable(await peekBalance(teamPayer(teamId)), new Date());

export const teamNamesOf = async (teamIds: (string | null | undefined)[]): Promise<Map<string, string>> => {
  const ids = [...new Set(teamIds.filter((teamId): teamId is string => Boolean(teamId)))];
  if (!ids.length) return new Map();
  const teams = await TeamModel.find({ teamId: trusted({ $in: ids }) }, { teamId: 1, name: 1 }).lean<TeamDocument[]>();
  return new Map(teams.map((team) => [team.teamId, team.name]));
};

export const teamFacesOf = async (
  teamIds: (string | null | undefined)[],
): Promise<Map<string, Pick<Team, 'name' | 'picture'>>> => {
  const ids = [...new Set(teamIds.filter((teamId): teamId is string => Boolean(teamId)))];
  if (!ids.length) return new Map();
  const teams = await TeamModel.find({ teamId: trusted({ $in: ids }) }, { teamId: 1, name: 1, picture: 1 }).lean<
    TeamDocument[]
  >();
  return new Map(
    teams.map((team) => [
      team.teamId,
      { name: team.name, picture: team.picture ? profilePictureUrl(team.picture) : null },
    ]),
  );
};

const accountNames = async (emails: string[]): Promise<Map<string, string>> => {
  const accounts = await AccountModel.find(
    { emailHash: trusted({ $in: emails.map(lookupHash) }) },
    { email: 1, displayName: 1 },
  ).lean();
  return new Map(accounts.map((account) => [account.email, account.displayName.trim()]));
};

const nameOf = (member: TeamMemberDocument, names: Map<string, string>): string =>
  names.get(member.email) || nameFromEmail(member.email);

export const teamView = async (team: TeamDocument, you: TeamMemberDocument): Promise<Team> => {
  const members = await TeamMemberModel.find({ teamId: team.teamId, removedAt: null })
    .sort({ status: -1, joinedAt: 1, invitedAt: 1 })
    .lean<TeamMemberDocument[]>();
  const names = await accountNames(members.map((member) => member.email));
  const owner = members.find((member) => member.role === TEAM_ROLE.owner);
  return {
    teamId: team.teamId,
    name: team.name,
    picture: team.picture ? profilePictureUrl(team.picture) : null,
    role: you.role,
    active: await teamIsActive(team.teamId),
    ownerName: owner ? nameOf(owner, names) : nameFromEmail(team.ownerEmail),
    members: members.map((member) => ({
      email: member.email,
      name: nameOf(member, names),
      role: member.role,
      status: member.status,
      you: member.googleSub === you.googleSub,
    })),
  };
};

export const isActiveMemberEmail = async (teamId: string, email: string): Promise<boolean> =>
  Boolean(await TeamMemberModel.exists({ teamId, emailHash: lookupHash(email), ...activeMember }));

export const ownerEmailOf = async (teamId: string): Promise<string | null> => {
  const owner = await TeamMemberModel.findOne({ teamId, role: TEAM_ROLE.owner, ...activeMember }, { email: 1 }).lean();
  return owner?.email ?? null;
};

export const seatOwner = async (team: TeamDocument): Promise<boolean> => {
  const owner = await AccountModel.findOne({ googleSub: team.ownerSub }, { email: 1 }).lean();
  const email = owner?.email ?? team.ownerEmail;
  return TeamMemberModel.updateOne(
    { teamId: team.teamId, emailHash: lookupHash(email), removedAt: null },
    {
      $set: {
        role: TEAM_ROLE.owner,
        status: TEAM_MEMBER_STATUS.joined,
        googleSub: team.ownerSub,
        joinedAt: new Date(),
      },
      $setOnInsert: { email, invitedAt: null, invitedBy: null, inviteTokenHash: null },
    },
    { upsert: true },
  ).then(
    () => true,
    async (error: { code?: number }) => {
      if (error?.code !== MONGO_DUPLICATE_KEY) throw error;
      return Boolean(await memberOf(team.teamId, team.ownerSub));
    },
  );
};

// The owner is seated before the team goes live, so a webhook retry after a failure finishes the job.
export const activateTeam = async (teamId: string, subscriptionId: string): Promise<void> => {
  const team = await TeamModel.findOne({ teamId, deletedAt: null }).lean<TeamDocument>();
  if (!team || (team.activatedAt && (await memberOf(teamId, team.ownerSub)))) return;
  if (!(await seatOwner(team))) {
    Logger.error(`team ${teamId} was paid for, but its owner joined another team first; cancelling it, refund needed`);
    await cancelSubscription(subscriptionId);
    await TeamModel.updateOne({ teamId }, { $set: { deletedAt: new Date() } });
    return;
  }
  await TeamModel.updateOne({ teamId, activatedAt: null }, { $set: { activatedAt: new Date() } });
};
