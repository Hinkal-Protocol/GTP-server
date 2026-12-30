import { comparableName, TEAM_MEMBER_STATUS, TEAM_NAME_MAX_LENGTH, TEAM_ROLE } from '@gtp/shared';
import { deleteProfilePicture } from '@/API';
import { TEAM_ERRORS } from '@/constants';
import { lookupHash } from '@/functions/crypto/encryption';
import { Logger } from '@/functions/utils';
import { DraftModel, TeamMemberModel, TeamModel } from '@/models';
import { syncSubscription } from '@/services/billing/fulfill';
import { turnOffPayg } from '@/services/billing/payg';
import { endSubscriptionAtPeriodEnd, resumeSubscription } from '@/services/billing/stripe';
import { hideTeamChats } from '@/services/requests/hide-chat';
import { peekBalance } from '@/services/usage/balances';
import { teamPayer } from '@/services/usage/spend';
import type { AccountDocument, TeamDocument, TeamMemberDocument } from '@/types';
import { isInvitableRole } from './invites';
import { membershipOf, restorableTeamOf, seatOwner } from './teams';

const tidyName = (name: string): string => name.trim().replace(/\s+/g, ' ');

export const cleanTeamName = (input: unknown): { name: string } | { error: string } => {
  const name = typeof input === 'string' ? tidyName(input) : '';
  if (!name) return { error: TEAM_ERRORS.nameRequired };
  if (name.length > TEAM_NAME_MAX_LENGTH) return { error: TEAM_ERRORS.nameTooLong };
  return { name };
};

export const renameTeam = async (teamId: string, name: string): Promise<void> => {
  await TeamModel.updateOne({ teamId }, { $set: { name } });
};

export const replaceTeamPicture = async (teamId: string, picture: string | null): Promise<void> => {
  const previous = await TeamModel.findOneAndUpdate(
    { teamId },
    { $set: { picture } },
    { projection: { picture: 1 } },
  ).lean<TeamDocument>();
  if (previous?.picture) await deleteProfilePicture(previous.picture);
};

export const teammateOf = (teamId: string, email: unknown) =>
  TeamMemberModel.findOne({
    teamId,
    emailHash: lookupHash(typeof email === 'string' ? email : ''),
    removedAt: null,
  }).lean<TeamMemberDocument>();

export const invitedMemberOf = async (teamId: string, email: unknown): Promise<TeamMemberDocument | null> => {
  const member = await teammateOf(teamId, email);
  return member?.status === TEAM_MEMBER_STATUS.invited ? member : null;
};

export const setMemberRole = async (member: TeamMemberDocument, role: unknown): Promise<string | null> => {
  if (member.role === TEAM_ROLE.owner) return TEAM_ERRORS.ownerLocked;
  if (!isInvitableRole(role)) return TEAM_ERRORS.roleInvalid;
  await TeamMemberModel.updateOne(
    { teamId: member.teamId, emailHash: lookupHash(member.email), removedAt: null },
    { $set: { role } },
  );
  return null;
};

export const removeMember = async (member: TeamMemberDocument): Promise<string | null> => {
  if (member.role === TEAM_ROLE.owner) return TEAM_ERRORS.ownerLocked;
  await TeamMemberModel.updateOne(
    { teamId: member.teamId, emailHash: lookupHash(member.email), removedAt: null },
    { $set: { removedAt: new Date(), inviteTokenHash: null } },
  );
  if (member.googleSub) await DraftModel.deleteMany({ owner: member.googleSub, teamId: member.teamId });
  return null;
};

export const leaveTeam = async (member: TeamMemberDocument): Promise<string | null> =>
  member.role === TEAM_ROLE.owner ? TEAM_ERRORS.ownerCantLeave : removeMember(member);

const endTeamPlan = async (teamId: string): Promise<boolean> => {
  const payer = teamPayer(teamId);
  const { subscriptionId } = await peekBalance(payer);
  try {
    await turnOffPayg(payer);
    if (subscriptionId) await endSubscriptionAtPeriodEnd(subscriptionId);
    return true;
  } catch (error) {
    Logger.error(`ending the plan of team ${teamId} failed:`, error);
    return false;
  }
};

const cleanUp = async (what: string, step: () => Promise<unknown>): Promise<void> => {
  try {
    await step();
  } catch (error) {
    Logger.error(`${what} failed:`, error);
  }
};

export const deleteTeam = async (team: TeamDocument): Promise<string | null> => {
  if (!(await endTeamPlan(team.teamId))) return TEAM_ERRORS.planCancelFailed;
  const now = new Date();
  await TeamMemberModel.updateMany(
    { teamId: team.teamId, removedAt: null },
    { $set: { removedAt: now, inviteTokenHash: null } },
  );
  await TeamModel.updateOne({ teamId: team.teamId }, { $set: { deletedAt: now } });
  await cleanUp(`hiding the chats of deleted team ${team.teamId}`, () => hideTeamChats(team.teamId));
  await cleanUp(`deleting the drafts of deleted team ${team.teamId}`, () =>
    DraftModel.deleteMany({ teamId: team.teamId }),
  );
  return null;
};

export const sameTeamName = (team: TeamDocument, typed: unknown): boolean =>
  typeof typed === 'string' && comparableName(typed) === comparableName(team.name);

export const restoreTeam = async (
  person: Pick<AccountDocument, 'email' | 'googleSub'>,
): Promise<{ team: TeamDocument } | { error: string }> => {
  if (await membershipOf(person)) return { error: TEAM_ERRORS.alreadyOnTeam };
  const restorable = await restorableTeamOf(person);
  if (!restorable) return { error: TEAM_ERRORS.nothingToRestore };
  const { team, subscriptionId } = restorable;
  if (!(await resumeSubscription(subscriptionId))) {
    await syncSubscription(subscriptionId);
    return { error: TEAM_ERRORS.nothingToRestore };
  }
  await TeamModel.updateOne({ teamId: team.teamId }, { $set: { deletedAt: null } });
  if (!(await seatOwner(team))) {
    await endSubscriptionAtPeriodEnd(subscriptionId);
    await TeamModel.updateOne({ teamId: team.teamId }, { $set: { deletedAt: new Date() } });
    return { error: TEAM_ERRORS.alreadyOnTeam };
  }
  await syncSubscription(subscriptionId);
  return { team: { ...team, deletedAt: null } };
};
