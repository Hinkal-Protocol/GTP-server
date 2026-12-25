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

const askerLabel = (name: string, team: string | null): string => (team ? `${name} from ${team}` : name);

const resultReaderOf = (found: RequestDocument, team: string | null): string =>
  team ?? firstNameOf(found.requesterName);

const askedBySeveral = (found: RequestDocument): boolean => found.questions.some((question) => question.askedByEmail);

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

// A team's answers reach the members who asked while they're still on it, else the team's owner.
const askerRecipientsOf = async (found: RequestDocument): Promise<string[]> => {
  const { teamId, requesterEmail } = found;
  if (!requesterEmail) return [];
  if (!teamId) return [requesterEmail];
  const added = found.questions.flatMap((question) =>
    question.askedByEmail && question.decision !== QUESTION_DECISION.cancelled ? [question.askedByEmail] : [],
  );
  const askers = [...new Set([requesterEmail, ...added])];
  const active = await Promise.all(askers.map((email) => isActiveMemberEmail(teamId, email)));
  const emails = askers.filter((_email, index) => active[index]);
  if (active[0]) return emails;
  const owner = await ownerEmailOf(teamId);
  return owner ? [...new Set([owner, ...emails])] : emails;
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
  const asker = askerLabel(found.requesterName, team);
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

export const sendAddedQuestionEmail = async (
  found: RequestDocument,
  count = 1,
  addedBy = found.requesterName,
): Promise<void> => {
  const team = await teamNameOf(found);
  const asker = askerLabel(addedBy, team);
  const first = askedBySeveral(found) ? resultReaderOf(found, team) : firstNameOf(found.requesterName);
  const several = count > 1;
  const what = several ? `${count} questions` : 'a question';

  try {
    const token = await issueInviteToken(found.requestId);
    const messageId = await sendEmail(
      found.subjectEmail,
      `${asker} added ${what} for you`,
      {
        preheader: `${waitingWith(count)} with the ones ${first} sent earlier.`,
        title: `${firstNameOf(addedBy)} added ${what}`,
        paragraphs: [`${several ? 'They sit' : 'It sits'} with the questions ${first} sent you earlier.`],
        cta: { label: `See all of ${first}’s questions`, url: inviteUrl(token) },
        note: `Same deal: ${resultReaderOf(found, team)} sees only the answers.`,
        warning: INVITE_LINK_WARNING,
      },
      addedBy,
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
    const recipients = await askerRecipientsOf(found);
    if (!recipients.length) return;
    const name = await subjectNameOf(found);
    const content = askerEmailContent(found, outcome, name, await subjectPersonOf(found, name));
    await Promise.all(recipients.map((to) => sendEmail(to, ASKER_EMAIL_SUBJECTS[outcome](name), content)));
  } catch (error) {
    Logger.error('asker email failed:', error);
  }
};

const usageNoticeParagraphs = (rest: string, team: boolean): string[] =>
  team
    ? [
        `Your team ran out of usage. Add more to get ${rest}.`,
        'Turn on pay as you go for the team, or raise its limit, in Settings, Usage.',
      ]
    : [`You ran out of usage. Add more to get ${rest}.`];

const usageBlockedContent = (first: string, portrait: EmailPerson, team: boolean, several: boolean): EmailContent => ({
  preheader: `Add usage to get ${several ? 'them' : 'it'}.`,
  portrait,
  title: several ? `${first}’s answers are waiting` : `${first}’s answer is waiting`,
  paragraphs: usageNoticeParagraphs(several ? 'your answers' : 'your answer', team),
  cta: { label: 'Add usage', url: pricingUrl() },
});

const usagePartlyBlockedContent = (
  first: string,
  portrait: EmailPerson,
  team: boolean,
  requestId: string,
): EmailContent => ({
  preheader: 'Add usage to get the rest.',
  portrait,
  title: `Some of ${first}’s answers are ready`,
  paragraphs: usageNoticeParagraphs('the rest', team),
  cta: { label: 'Add usage', url: pricingUrl() },
  secondCta: { label: 'Read the answers', url: askedUrl(requestId), quiet: true },
});

export const sendUsageBlockedEmail = async (found: RequestDocument): Promise<void> => {
  try {
    const owner = found.teamId ? await ownerEmailOf(found.teamId) : null;
    const to = owner ?? found.requesterEmail;
    if (!to) return;
    const name = await subjectNameOf(found);
    const first = firstNameOf(name);
    const portrait = await subjectPersonOf(found, name);
    const team = Boolean(owner);
    const accepted = acceptedQuestions(found);
    const content = accepted.some((question) => question.artifact)
      ? usagePartlyBlockedContent(first, portrait, team, found.requestId)
      : usageBlockedContent(first, portrait, team, accepted.length > 1);
    await sendEmail(to, content.title, content);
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
  const teamAsked = askedBySeveral(found);

  try {
    const reader = resultReaderOf(found, await teamNameOf(found));
    const receiver = teamAsked ? reader : found.requesterName;
    const subject = several
      ? `Your answers are on their way to ${receiver}`
      : `Your answer is on its way to ${receiver}`;
    await sendEmail(found.subjectEmail, subject, {
      preheader: `${reader} sees only the ${several ? 'answers' : 'answer'}, never your emails.`,
      title: several ? 'Your answers are ready' : 'Your answer is ready',
      paragraphs: [
        several
          ? `GTP generated verified answers and sent them to ${reader}. They see only the answers, never your emails.`
          : `GTP generated a verified answer and sent it to ${reader}. They see only the answer, never your emails.`,
      ],
      ...(!teamAsked && { box: [{ person: await askerPersonOf(found) }] }),
      cta: { label: 'See your answers', url: answerUrl(found.requestId) },
    });
  } catch (error) {
    Logger.error('check email finished failed:', error);
  }
};

export const sendShareAskedEmail = async (found: RequestDocument, email: string): Promise<void> => {
  const asker = askerLabel(found.requesterName, await teamNameOf(found));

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
