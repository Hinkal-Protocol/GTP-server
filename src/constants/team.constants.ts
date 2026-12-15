import { TEAM_INVITE_TTL_DAYS, TEAM_NAME_MAX_LENGTH } from '@gtp/shared';
import { MILLISECONDS_PER_DAY, MILLISECONDS_PER_MINUTE } from './time.constants';

export const TEAM_ID_PREFIX = 'team_';
export const TEAM_ID_LENGTH = 16;
export const TEAM_PAYER_PREFIX = 'team:';
export const TEAM_INVITE_MAX_AGE_MS = TEAM_INVITE_TTL_DAYS * MILLISECONDS_PER_DAY;
export const TEAM_INVITES_PER_DAY = 50;
export const TEAM_RESEND_COOLDOWN_MS = 10 * MILLISECONDS_PER_MINUTE;
export const PERSONAL_TEAM_SUFFIX = '’s team';

export const TEAM_ERRORS = {
  notFound: 'That team doesn’t exist anymore.',
  notMember: 'You’re not on this team anymore. Switch to Personal to keep going.',
  adminOnly: 'Only the team’s admins can do this.',
  ownerOnly: 'Only the team’s owner can do this.',
  ownerCantLeave: 'You own this team, so you can’t leave it. Delete the team instead.',
  ownerLocked: 'The team’s owner can’t be changed or removed.',
  alreadyOnTeam: 'You’re already on a team. Leave it first to start a new one.',
  nameRequired: 'Give your team a name.',
  nameTooLong: `Keep the team name under ${TEAM_NAME_MAX_LENGTH} characters.`,
  nameMismatch: 'Type the team’s name exactly to confirm.',
  planCancelFailed: 'We couldn’t cancel the team’s plan, so the team wasn’t deleted. Try again in a minute.',
  restorable: 'Your deleted team’s plan is still paid for. Restore the team for free instead.',
  nothingToRestore: 'There’s no team to restore anymore. Its plan has ended.',
  invitesRequired: 'Add at least one person to invite.',
  invitesTooMany: 'That’s too many invites at once. Send fewer and try again.',
  inviteEmail: 'One of the emails doesn’t look right.',
  inviteRole: 'Pick Admin or Member for each person.',
  inviteTwice: 'The same email is in the list twice.',
  alreadyMember: (email: string) => `${email} is already on the team.`,
  onAnotherTeam: (email: string) => `${email} is already on another team.`,
  memberNotFound: 'That person isn’t on the team.',
  inviteInvalid: 'This team invite isn’t valid anymore. Ask the team’s admin for a new one.',
  inviteWrongAccount: (email: string) => `This invite is for ${email}. Sign in with that Google account to join.`,
  planEnded: 'The team’s plan has ended, so no one can ask new questions. The team’s questions stay readable.',
  roleInvalid: 'Pick Admin or Member.',
  waitingOnTeammate: (name: string) =>
    `${name}’s question to this person is still waiting. You can follow up once they answer.`,
  invitesToday: 'That’s a lot of invites for one day. Try again tomorrow.',
  resendSoon: 'That invite was just sent. Give it a few minutes before sending it again.',
  pending: 'The team’s payment hasn’t gone through yet.',
} as const;
