import { TEAM_ROLE } from '@gtp/shared';
import type { Request } from 'express';
import type { HydratedDocument } from 'mongoose';
import { TEAM_ERRORS } from '@/constants';
import { TeamModel } from '@/models';
import { spaceOf } from '@/services/teams/space';
import { firstTeamName, membershipOf, newTeamId, pendingTeamOf, restorableTeamOf } from '@/services/teams/teams';
import { isTeamPayer, teamIdOfPayer, teamPayer } from '@/services/usage/spend';
import type { AccountDocument } from '@/types';

export type Payer = { payer: string } | { error: string };

// A team owner whose plan ended buys again for the same team, so its questions carry on.
export const teamPayerFor = async (session: HydratedDocument<AccountDocument>): Promise<Payer> => {
  const member = await membershipOf(session);
  if (member && member.role !== TEAM_ROLE.owner) return { error: TEAM_ERRORS.alreadyOnTeam };
  if (member) return { payer: teamPayer(member.teamId) };
  if (await restorableTeamOf(session)) return { error: TEAM_ERRORS.restorable };
  const pending = await pendingTeamOf(session);
  if (pending) return { payer: teamPayer(pending.teamId) };
  const teamId = newTeamId();
  await TeamModel.create({
    teamId,
    name: firstTeamName(session.email),
    ownerSub: session.googleSub,
    ownerEmail: session.email,
  });
  return { payer: teamPayer(teamId) };
};

export const ownsTeamPayer = async (payer: string, session: Pick<AccountDocument, 'googleSub'>): Promise<boolean> =>
  isTeamPayer(payer) && Boolean(await TeamModel.exists({ teamId: teamIdOfPayer(payer), ownerSub: session.googleSub }));

export const portalPayerOf = async (session: HydratedDocument<AccountDocument>, team: boolean): Promise<Payer> => {
  if (!team) return { payer: session.email };
  const member = await membershipOf(session);
  if (!member) return { error: TEAM_ERRORS.notMember };
  return member.role === TEAM_ROLE.owner ? { payer: teamPayer(member.teamId) } : { error: TEAM_ERRORS.ownerOnly };
};

export const paygPayerOf = async (req: Request, session: HydratedDocument<AccountDocument>): Promise<Payer> => {
  const space = await spaceOf(req, session);
  if (!space) return { error: TEAM_ERRORS.notMember };
  if (!space.teamId) return { payer: session.email };
  const member = await membershipOf(session);
  return member?.role === TEAM_ROLE.owner ? { payer: teamPayer(space.teamId) } : { error: TEAM_ERRORS.ownerOnly };
};
