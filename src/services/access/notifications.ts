import { ACCESS_INVITE_PREHEADER, ACCESS_INVITE_TTL_DAYS, EMAIL_ABOUT_GTP } from '@/constants';
import { sendEmail } from '@/functions/mail';
import { firstNameOf } from '@/functions/utils';
import { WaitlistModel } from '@/models';
import type { AccessInviter, EmailContent, EmailCta } from '@/types';

const dayOf = (date: Date, withYear: boolean): string =>
  date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  });

const memberInviteContent = (inviter: AccessInviter, cta: EmailCta): EmailContent => ({
  preheader: ACCESS_INVITE_PREHEADER,
  cover: true,
  sender: { name: inviter.name, detail: inviter.email, picture: inviter.picture },
  title: `${inviter.name} invited you to GTP`,
  paragraphs: [`GTP is invite only for now. ${firstNameOf(inviter.name)} saved you a spot.`],
  box: [{ text: EMAIL_ABOUT_GTP }],
  cta,
  note: `The link works once, for ${ACCESS_INVITE_TTL_DAYS} days.`,
});

const waitlistInviteContent = (joinedAt: Date | null, cta: EmailCta): EmailContent => ({
  preheader: joinedAt ? `You joined the waitlist on ${dayOf(joinedAt, false)}. You’re in.` : ACCESS_INVITE_PREHEADER,
  cover: true,
  title: 'Your spot on GTP is ready',
  paragraphs: joinedAt
    ? [`You joined the GTP waitlist on ${dayOf(joinedAt, true)} with this email. Thanks for waiting.`]
    : [],
  box: [{ text: EMAIL_ABOUT_GTP }],
  cta,
  note: `The link works once, for ${ACCESS_INVITE_TTL_DAYS} days.`,
});

export const sendAccessInviteEmail = async (to: string, url: string, inviter: AccessInviter | null): Promise<void> => {
  const cta = { label: 'Join GTP', url };
  if (inviter) {
    await sendEmail(to, `${inviter.name} invited you to GTP`, memberInviteContent(inviter, cta), inviter.name);
    return;
  }

  const waitlisted = await WaitlistModel.findOne({ email: to }, { createdAt: 1 });
  await sendEmail(to, 'Your GTP spot is ready', waitlistInviteContent(waitlisted?.createdAt ?? null, cta));
};
