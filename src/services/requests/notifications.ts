import { QUESTION_DECISION } from '@gtp/shared';
import { ASKER_EMAIL_SUBJECTS, ASKER_OUTCOME, INVITE_LINK_WARNING, REQUEST_INVITE_TTL_DAYS } from '@/constants';
import { answerResultUrl, answerUrl, askComposeUrl, askedUrl, inviteUrl, pricingUrl } from '@/functions/http';
import { sendEmail } from '@/functions/mail';
import { firstNameOf, Logger } from '@/functions/utils';
import { accountPictureOf } from '@/services/auth/account-picture';
import { isActiveMemberEmail, ownerEmailOf, teamNamesOf } from '@/services/teams/teams';
import type { AskerOutcome, EmailContent, EmailPerson, QuestionRecord, RequestDocument } from '@/types';
import { markNotSent, rememberInviteMessage } from './delivery';
import { acceptedQuestions, issueInviteToken } from './invite';
import { askerWording, subjectNameOf } from './requests';

const teamNameOf = async (found: RequestDocument): Promise<string | null> =>
  found.teamId ? ((await teamNamesOf([found.teamId])).get(found.teamId) ?? null) : null;

const askerLabel = (found: RequestDocument, team: string | null): string =>
  team ? `${found.requesterName} from ${team}` : found.requesterName;

const resultReaderOf = (found: RequestDocument, team: string | null): string =>
  team ?? firstNameOf(found.requesterName);

const askerPersonOf = async (found: RequestDocument): Promise<EmailPerson> => ({
  name: found.requesterName,
  detail: found.requesterEmail,
  picture: await accountPictureOf({ email: found.requesterEmail }),
});

const subjectPersonOf = async (found: RequestDocument, name: string): Promise<EmailPerson> => ({
  name,
  detail: found.subjectEmail,
  picture: await accountPictureOf(
    found.subjectGoogleSub ? { googleSub: found.subjectGoogleSub } : { email: found.subjectEmail },
  ),
});

// A team's answers reach the member who asked while they're still on it, else the team's owner.
const askerRecipientOf = async (found: RequestDocument): Promise<string | null> => {
  if (!found.requesterEmail) return null;
  if (!found.teamId || (await isActiveMemberEmail(found.teamId, found.requesterEmail))) return found.requesterEmail;
  return ownerEmailOf(found.teamId);
};

const firstAskContent = (found: RequestDocument, reader: string, sender: EmailPerson, url: string): EmailContent => {
  const first = firstNameOf(found.requesterName);
  const count = found.questions.length;
  if (count > 1) {
    return {
      preheader: `${reader} only sees the answers, never your emails.`,
      sender,
      title: `${first} has ${count} questions for you`,
      paragraphs: [
        `${first} asked you ${count} questions on GTP. You decide, one by one, whether to answer. For each one you answer, ${reader} gets only a short answer and what backs it up, never your emails, messages or files.`,
      ],
      cta: { label: `See ${first}’s questions`, url },
      warning: INVITE_LINK_WARNING,
    };
  }

  return {
    preheader: `${reader} only sees the answer, never your emails.`,
    sender,
    title: `${first} has a question for you`,
    paragraphs: [
      `${first} asked you a question on GTP. You decide whether to answer. If you do, ${reader} gets only a short answer and what backs it up, never your emails, messages or files.`,
    ],
    cta: { label: `See ${first}’s question`, url },
    warning: INVITE_LINK_WARNING,
  };
};

const followUpContent = (found: RequestDocument, reader: string, sender: EmailPerson, url: string): EmailContent => {
  const first = firstNameOf(found.requesterName);
  const count = found.questions.length;
  const several = count > 1;
  return {
    preheader: `Same as last time: ${reader} sees only your ${several ? 'answers' : 'answer'}.`,
    sender,
    title: several ? `${count} follow-up questions from ${first}` : `A follow-up from ${first}`,
    paragraphs: [
      `It works like last time. You decide whether to answer, and ${reader} gets only the ${several ? 'answers' : 'answer'}, never your emails, messages or files.`,
    ],
    cta: { label: several ? 'See the follow-ups' : 'See the follow-up', url },
    note: `The link works for ${REQUEST_INVITE_TTL_DAYS} days.`,
    warning: INVITE_LINK_WARNING,
  };
};

export const sendInviteEmail = async (found: RequestDocument, followUp: boolean): Promise<void> => {
  const team = await teamNameOf(found);
  const asker = askerLabel(found, team);
  const reader = resultReaderOf(found, team);
  const count = found.questions.length;
  const several = count > 1;
  const followUpWhat = several ? `${count} follow-up questions` : 'a follow-up question';
  const firstWhat = several ? `${count} questions` : 'a question';
  const what = followUp ? followUpWhat : firstWhat;

  try {
    const token = await issueInviteToken(found.requestId);
    const sender = await askerPersonOf(found);
    const content = followUp
      ? followUpContent(found, reader, sender, inviteUrl(token))
      : firstAskContent(found, reader, sender, inviteUrl(token));
    const messageId = await sendEmail(found.subjectEmail, `${asker} has ${what} for you`, content, found.requesterName);
    await rememberInviteMessage(found.requestId, messageId);
  } catch (error) {
    Logger.error('invite email failed:', error);
    await markNotSent(found.requestId);
  }
};

const waitingWith = (count: number): string => {
  if (count === 1) return 'It’s waiting';
  if (count === 2) return 'Both are waiting';
  return 'They’re waiting';
};

export const sendAddedQuestionEmail = async (found: RequestDocument, count = 1): Promise<void> => {
  const team = await teamNameOf(found);
  const asker = askerLabel(found, team);
  const first = firstNameOf(found.requesterName);
  const several = count > 1;
  const what = several ? `${count} questions` : 'a question';

  try {
    const token = await issueInviteToken(found.requestId);
    const messageId = await sendEmail(
      found.subjectEmail,
      `${asker} added ${what} for you`,
      {
        preheader: `${waitingWith(count)} with the ones ${first} sent earlier.`,
        title: `${first} added ${what}`,
        paragraphs: [`${several ? 'They sit' : 'It sits'} with the questions ${first} sent you earlier.`],
        cta: { label: `See all of ${first}’s questions`, url: inviteUrl(token) },
        note: `Same deal: ${resultReaderOf(found, team)} sees only the answers.`,
        warning: INVITE_LINK_WARNING,
      },
      found.requesterName,
    );
    await rememberInviteMessage(found.requestId, messageId);
  } catch (error) {
    Logger.error('added question email failed:', error);
  }
};

const askerEmailContent = (
  found: RequestDocument,
  outcome: AskerOutcome,
  name: string,
  person: EmailPerson,
): EmailContent => {
  const asked = (
    outcome === ASKER_OUTCOME.answered
      ? acceptedQuestions(found)
      : found.questions.filter((question) => question.decision !== QUESTION_DECISION.cancelled)
  ).map(askerWording);
  const several = asked.length > 1;
  const first = firstNameOf(name);
  if (outcome === ASKER_OUTCOME.answered) {
    const declined = found.questions
      .filter((question) => question.decision === QUESTION_DECISION.declined)
      .map(askerWording);
    return {
      preheader: `${first} agreed to answer. Here’s what GTP found.`,
      title: `${first} answered your ${several ? 'questions' : 'question'}`,
      paragraphs: [`GTP checked the accounts ${first} connected.`],
      box: [
        { person },
        ...asked.map((question) => ({ question })),
        ...declined.map((question) => ({ label: 'Not answered', question })),
      ],
      cta: { label: several ? 'See the answers' : 'See the answer', url: askedUrl(found.requestId) },
    };
  }

  return {
    preheader: 'Nothing was shared with you. You can ask someone else.',
    portrait: person,
    title: `${first} chose not to answer`,
    paragraphs: [
      `Nothing from ${first}’s accounts was shared with you. ${several ? 'Your questions were:' : 'Your question was:'}`,
    ],
    quotes: asked,
    cta: { label: 'Ask someone else', url: askComposeUrl(), quiet: true },
  };
};

export const sendAskerEmail = async (found: RequestDocument, outcome: AskerOutcome): Promise<void> => {
  try {
    const to = await askerRecipientOf(found);
    if (!to) return;
    const name = await subjectNameOf(found);
    const person = await subjectPersonOf(found, name);
    await sendEmail(to, ASKER_EMAIL_SUBJECTS[outcome](name), askerEmailContent(found, outcome, name, person));
  } catch (error) {
    Logger.error('asker email failed:', error);
  }
};

const usageBlockedContent = (first: string, portrait: EmailPerson, team: boolean): EmailContent =>
  team
    ? {
        preheader: `Turn on pay as you go to let ${first} finish answering.`,
        portrait,
        title: `${first}’s answer is waiting`,
        paragraphs: [
          `${first} is ready to answer, but your team doesn’t have enough GTP usage left for the check, so GTP can’t generate the answer yet.`,
          `Turn on pay as you go for the team, or raise its limit, in Settings, Usage. Then ${first} can finish answering.`,
        ],
        cta: { label: 'See plans', url: pricingUrl() },
      }
    : {
        preheader: `${first} is ready to answer. Upgrade your plan to continue.`,
        portrait,
        title: `${first}’s answer is waiting`,
        paragraphs: [
          `${first} is ready to answer, but you don’t have enough GTP usage left for the check, so GTP can’t generate the answer yet.`,
          `Upgrade your plan, and ${first} can finish answering.`,
        ],
        cta: { label: 'See plans', url: pricingUrl() },
      };

export const sendUsageBlockedEmail = async (found: RequestDocument): Promise<void> => {
  try {
    const owner = found.teamId ? await ownerEmailOf(found.teamId) : null;
    const to = owner ?? found.requesterEmail;
    if (!to) return;
    const name = await subjectNameOf(found);
    const whose = owner ? 'your team’s' : 'your';
    await sendEmail(
      to,
      `${name}’s answer is waiting on ${whose} usage`,
      usageBlockedContent(firstNameOf(name), await subjectPersonOf(found, name), Boolean(owner)),
    );
  } catch (error) {
    Logger.error('usage email failed:', error);
  }
};

export const sendUsageBackEmail = async (found: RequestDocument): Promise<void> => {
  try {
    const reader = resultReaderOf(found, await teamNameOf(found));
    const token = await issueInviteToken(found.requestId);
    await sendEmail(found.subjectEmail, `${reader} added usage, try your check again`, {
      preheader: 'Open it to try running the check again.',
      title: 'Try your check again',
      paragraphs: [
        `Your check couldn’t run earlier because ${reader} had run out of GTP usage. They’ve added more, so you can try running it again.`,
      ],
      box: [{ person: await askerPersonOf(found) }],
      cta: { label: 'Try again', url: inviteUrl(token) },
      warning: INVITE_LINK_WARNING,
    });
  } catch (error) {
    Logger.error('usage back email failed:', error);
  }
};

export const sendCheckDoneEmail = async (found: RequestDocument): Promise<void> => {
  const several = acceptedQuestions(found).length > 1;

  try {
    const reader = resultReaderOf(found, await teamNameOf(found));
    const subject = several
      ? `Your answers are on their way to ${found.requesterName}`
      : `Your answer is on its way to ${found.requesterName}`;
    await sendEmail(found.subjectEmail, subject, {
      preheader: `${reader} sees only the ${several ? 'answers' : 'answer'}, never your emails.`,
      title: several ? 'Your answers are ready' : 'Your answer is ready',
      paragraphs: [
        several
          ? `GTP generated verified answers and sent them to ${reader}. They see only the answers, never your emails.`
          : `GTP generated a verified answer and sent it to ${reader}. They see only the answer, never your emails.`,
      ],
      box: [{ person: await askerPersonOf(found) }],
      cta: { label: 'See your answers', url: answerUrl(found.requestId) },
    });
  } catch (error) {
    Logger.error('check email finished failed:', error);
  }
};

export const sendShareAskedEmail = async (found: RequestDocument, email: string): Promise<void> => {
  const asker = askerLabel(found, await teamNameOf(found));

  try {
    const token = await issueInviteToken(found.requestId);
    await sendEmail(found.subjectEmail, `${asker} wants to share one of your answers`, {
      preheader: `It would go to ${email}. Nothing moves without your OK.`,
      title: `${firstNameOf(found.requesterName)} wants to share your answer`,
      paragraphs: ['Here’s who would see it and what they’d get.'],
      box: [
        { label: 'Who', person: { name: email, detail: `Shared by ${found.requesterName}`, picture: null } },
        { label: 'What', text: `One of your answers to ${found.requesterName}` },
      ],
      closing: 'They’d get the answer only. Never your emails or files.',
      cta: { label: 'Approve or decline', url: inviteUrl(token) },
      note: 'Do nothing and it stays private.',
      warning: INVITE_LINK_WARNING,
    });
  } catch (error) {
    Logger.error('share asked email failed:', error);
  }
};

export const sendShareApprovedEmail = async (
  found: RequestDocument,
  question: QuestionRecord,
  email: string,
): Promise<void> => {
  try {
    const name = await subjectNameOf(found);
    const first = firstNameOf(name);
    const shared = `${found.requesterName} shared an answer about ${name}`;
    await sendEmail(
      email,
      shared,
      {
        preheader: `${first} approved it. You’ll see the answer, not the data behind it.`,
        cover: true,
        title: shared,
        paragraphs: [`${first} approved sharing it with you.`],
        box: [{ person: await subjectPersonOf(found, name) }],
        closing: `GTP checked ${first}’s accounts privately. You see the answer, not the data behind it.`,
        cta: { label: 'See the answer', url: answerResultUrl(found.requestId, question.questionId) },
        note: `Sign in with ${email} to open it.`,
      },
      found.requesterName,
    );
  } catch (error) {
    Logger.error('share approved email failed:', error);
  }
};
