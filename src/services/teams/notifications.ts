import { TEAM_INVITE_TTL_DAYS } from '@gtp/shared';
import { EMAIL_ABOUT_GTP } from '@/constants';
import { teamInviteUrl } from '@/functions/http';
import { sendEmail } from '@/functions/mail';
import { Logger } from '@/functions/utils';
import { accountPictureOf } from '@/services/auth/account-picture';

interface TeamInviteEmail {
  to: string;
  teamName: string;
  inviterName: string;
  inviterEmail: string;
  token: string;
}

export const sendTeamInviteEmail = async (invite: TeamInviteEmail): Promise<boolean> => {
  const { to, teamName, inviterName, inviterEmail, token } = invite;
  const title = `${inviterName} added you to ${teamName} on GTP`;
  try {
    await sendEmail(
      to,
      title,
      {
        preheader: 'Join the team to send questions and see the answers.',
        cover: true,
        sender: { name: inviterName, detail: inviterEmail, picture: await accountPictureOf({ email: inviterEmail }) },
        title,
        paragraphs: [
          'Everyone on the team sees the questions the team sends, and the answers. Questions about you stay yours.',
        ],
        box: [{ text: EMAIL_ABOUT_GTP }],
        cta: { label: `Join ${teamName}`, url: teamInviteUrl(token) },
        note: `This invite is for ${to} and works for ${TEAM_INVITE_TTL_DAYS} days. Sign in with that account to join.`,
      },
      inviterName,
    );
    return true;
  } catch (error) {
    Logger.error('team invite email failed:', error);
    return false;
  }
};
