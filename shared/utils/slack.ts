import {
  SLACK_MIN_MESSAGE_LENGTH,
  SLACK_PARTICIPANT_TITLE,
  SLACK_PERSON_PREFIX,
  SLACK_SUBJECT_MENTION,
  SLACK_THREAD_BROADCAST,
} from '../constants';
import type { EvidenceItem, SlackConversation, SlackMessage, SlackPerson } from '../types';

export const slackConversationLabel = (conversation: SlackConversation): string => {
  if (conversation.is_im) return 'dm';
  if (conversation.is_mpim) return 'group-dm';
  return `#${conversation.name ?? conversation.id}`;
};

export const isSlackChannelLabel = (label: string): boolean => label.startsWith('#');

export const slackPersonId = (participant: string | undefined): string | null =>
  participant?.startsWith(SLACK_PERSON_PREFIX) ? participant.slice(SLACK_PERSON_PREFIX.length) : null;

export const slackParticipant = (userId: string, person: SlackPerson | undefined): string => {
  const address = person?.email ?? `${SLACK_PERSON_PREFIX}${userId}`;
  if (!person?.name) return address;
  return person.title ? `${person.name} (${person.title}) <${address}>` : `${person.name} <${address}>`;
};

export const slackParticipantTitle = (participant: string | undefined): string | null =>
  participant?.match(SLACK_PARTICIPANT_TITLE)?.[1] ?? null;

const isPersonMessage = (message: SlackMessage): boolean =>
  Boolean(message.user) && !message.bot_id && (!message.subtype || message.subtype === SLACK_THREAD_BROADCAST);

// Slack writes mentions as <@U123> or <@U123|name>; the subject's own become one marker the model can recognise.
export const markSubjectMentions = (text: string, userId: string): string =>
  text.replace(
    new RegExp(`<@${userId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\|[^>]*)?>`, 'g'),
    SLACK_SUBJECT_MENTION,
  );

export const slackMessageToEvidence = (
  message: SlackMessage,
  conversation: SlackConversation,
  teamName: string,
  userId: string,
): EvidenceItem | null => {
  if (!isPersonMessage(message)) return null;

  const text = markSubjectMentions(message.text ?? '', userId)
    .replace(/\s*\n\s*\n\s*/g, '\n')
    .trim();
  if (text.length <= SLACK_MIN_MESSAGE_LENGTH) return null;

  const seconds = Number(message.ts ?? 0);
  if (!seconds) return null;

  const label = slackConversationLabel(conversation);
  const authored = message.user === userId;
  const counterpart = authored ? conversation.user : message.user;

  return {
    id: `${conversation.id}-${message.ts}`,
    provider: 'slack',
    kind: 'message',
    direction: authored ? 'authored' : 'received',
    title: label,
    body: text,
    participants:
      counterpart && counterpart !== userId
        ? [`${SLACK_PERSON_PREFIX}${counterpart}`, label, teamName]
        : [label, teamName],
    at: new Date(seconds * 1000).toISOString(),
    url: null,
  };
};

// A reply's permalink names the thread it belongs to; a message that starts a thread or stands alone has none.
export const slackThreadTs = (permalink: string | undefined): string | null => {
  if (!permalink) return null;
  try {
    return new URL(permalink).searchParams.get('thread_ts');
  } catch {
    return null;
  }
};

export const slackThreadLookupQuery = (channelName: string, afterDay: string, beforeDay: string): string =>
  `in:#${channelName} after:${afterDay} before:${beforeDay}`;
