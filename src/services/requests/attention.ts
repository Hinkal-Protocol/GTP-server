import { membershipOf } from '@/services/teams/teams';
import type { AccountDocument } from '@/types';
import { unseenAnswerContactCount, waitingContactCount } from './requests';

export const attentionOf = async (
  account: Pick<AccountDocument, 'email' | 'googleSub'>,
): Promise<{ waiting: number; newAnswers: number }> => {
  const requesterEmail = account.email.toLowerCase();
  const membership = await membershipOf(account);
  const [waiting, personal, team] = await Promise.all([
    waitingContactCount(account),
    unseenAnswerContactCount({ requesterEmail, teamId: null }),
    membership ? unseenAnswerContactCount({ requesterEmail, teamId: membership.teamId }) : 0,
  ]);
  return { waiting, newAnswers: personal + team };
};
