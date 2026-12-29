import { isAdminRole, memberOf, teamFacesOf } from '@/services/teams/teams';
import { DEFAULT_REQUESTER_NAME, REQUEST_ERRORS } from '@/constants';
import { nameFromEmail } from '@/functions/utils';
import type { AccountDocument, QuestionRecord, RequestDocument } from '@/types';
import { isAskerOf, isSubjectOf } from './requests';

export type Person = Pick<AccountDocument, 'email' | 'googleSub'>;

export const addRefusal = async (session: Person, found: RequestDocument): Promise<string | null> =>
  (await isAskerOf(session, found)) ? null : REQUEST_ERRORS.notYourRequest;

export const addedBy = (
  session: Pick<AccountDocument, 'email' | 'displayName'>,
  found: Pick<RequestDocument, 'requesterEmail'>,
): { askedByEmail?: string; askedByName?: string } => {
  const email = session.email.toLowerCase();
  if (email === found.requesterEmail.toLowerCase()) return {};
  return { askedByEmail: email, askedByName: session.displayName || nameFromEmail(email) || DEFAULT_REQUESTER_NAME };
};

export const askerOf = (
  found: Pick<RequestDocument, 'requesterEmail' | 'requesterName'>,
  question: Pick<QuestionRecord, 'askedByEmail' | 'askedByName'>,
) => ({
  email: question.askedByEmail ?? found.requesterEmail,
  name: question.askedByName ?? found.requesterName,
});

export const mayManageRound = async (
  session: Person,
  found: RequestDocument,
  question: Pick<QuestionRecord, 'askedByEmail'>,
): Promise<boolean> => {
  if (!found.teamId) return isAskerOf(session, found);
  const member = await memberOf(found.teamId, session.googleSub);
  const asked = (question.askedByEmail ?? found.requesterEmail) === session.email.toLowerCase();
  return member ? asked || isAdminRole(member.role) : false;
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
