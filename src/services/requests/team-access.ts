import { isAdminRole, memberOf, teamFacesOf } from '@/services/teams/teams';
import { REQUEST_ERRORS, TEAM_ERRORS } from '@/constants';
import type { AccountDocument, RequestDocument } from '@/types';
import { isAskerOf, isSubjectOf } from './requests';

export type Person = Pick<AccountDocument, 'email' | 'googleSub'>;

// In a team's shared chat, a waiting round stays with whoever asked it, so the answerer always sees who asked what.
export const addRefusal = async (session: Person, found: RequestDocument): Promise<string | null> => {
  if (!(await isAskerOf(session, found))) return REQUEST_ERRORS.notYourRequest;
  return found.teamId && found.requesterEmail !== session.email.toLowerCase()
    ? TEAM_ERRORS.waitingOnTeammate(found.requesterName)
    : null;
};

export const mayManageRound = async (session: Person, found: RequestDocument): Promise<boolean> => {
  if (!found.teamId) return isAskerOf(session, found);
  const member = await memberOf(found.teamId, session.googleSub);
  return member ? found.requesterEmail === session.email.toLowerCase() || isAdminRole(member.role) : false;
};

// Hiding removes the whole shared chat for everyone on the team, so only an admin can do it there.
export const mayHideChat = async (session: Person, found: RequestDocument): Promise<boolean> => {
  if (!found.teamId) return isAskerOf(session, found);
  const member = await memberOf(found.teamId, session.googleSub);
  return Boolean(member && isAdminRole(member.role));
};

export const askerSees = async (session: Person | null, found: RequestDocument): Promise<boolean> =>
  session ? !found.askerHiddenAt && (await isAskerOf(session, found)) : false;

export const askerTeamOf = async (found: RequestDocument) => {
  const team = found.teamId ? (await teamFacesOf([found.teamId])).get(found.teamId) : undefined;
  return { askerTeamName: team?.name ?? null, askerTeamPicture: team?.picture ?? null };
};

// A guest's verified email reads their own personal rounds; team rounds need a signed-in member.
export const canReadRound = async (
  session: Person | null,
  verifiedEmail: string | null,
  found: RequestDocument,
): Promise<boolean> =>
  Boolean(session && isSubjectOf(session, found) && !found.subjectHiddenAt) ||
  (await askerSees(session, found)) ||
  (!found.teamId && !found.askerHiddenAt && verifiedEmail === found.requesterEmail.toLowerCase());
