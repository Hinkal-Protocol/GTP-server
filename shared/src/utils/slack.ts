import {
  GMAIL_FILE_TYPES,
  SLACK_FILE_CHECK_INFO,
  SLACK_FILE_EXTENSION,
  SLACK_FILE_FIELDS,
  SLACK_FILE_IMAGE_THUMBS,
  SLACK_FILE_IMAGE_TYPES,
  SLACK_FILE_LABEL,
  SLACK_FILE_MAX_BYTES,
  SLACK_FILE_SHARE,
  SLACK_FILE_WORD_PREFIX_MIN,
  SLACK_FILES_HOST,
  SLACK_FILES_ORIGIN_HOST,
  SLACK_GROUP_LABEL,
  SLACK_PARTICIPANT_TITLE,
  SLACK_PERSON_PREFIX,
  SLACK_PREVIEW_LABEL,
  SLACK_PREVIEW_TEXT_MAX,
  SLACK_PREVIEWS_MAX,
  SLACK_SUBJECT_MENTION,
  SLACK_THREAD_BROADCAST,
} from '../constants';
import type {
  EvidenceItem,
  GmailFileType,
  SlackAttachment,
  SlackConversation,
  SlackFile,
  SlackFileShare,
  SlackFileShares,
  SlackFileType,
  SlackMessage,
  SlackPerson,
} from '../types';
import { cleanFileName } from './text';

export const slackConversationLabel = (conversation: SlackConversation): string => {
  if (conversation.is_im) return 'dm';
  if (conversation.is_mpim) return SLACK_GROUP_LABEL;
  return `#${conversation.name ?? conversation.id}`;
};

export const isSlackSelfDirect = (conversation: SlackConversation, userId: string | null | undefined): boolean =>
  Boolean(conversation.is_im && conversation.user && conversation.user === userId);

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
  Boolean(message.user) &&
  !message.bot_id &&
  (!message.subtype || message.subtype === SLACK_THREAD_BROADCAST || message.subtype === SLACK_FILE_SHARE);

const firstShares = (byConversation: Record<string, SlackFileShare[]> = {}): Record<string, SlackFileShare[]> =>
  Object.fromEntries(
    Object.entries(byConversation).flatMap(([conversationId, shares]) =>
      shares?.[0] ? [[conversationId, [{ ts: shares[0].ts, thread_ts: shares[0].thread_ts }]]] : [],
    ),
  );

const trimShares = (shares: SlackFileShares | undefined): Pick<SlackFile, 'shares'> =>
  shares ? { shares: { public: firstShares(shares.public), private: firstShares(shares.private) } } : {};

export const trimSlackFile = (file: SlackFile): SlackFile => ({
  ...(Object.fromEntries(
    SLACK_FILE_FIELDS.flatMap((field) => (file[field] === undefined ? [] : [[field, file[field]]])),
  ) as SlackFile),
  ...trimShares(file.shares),
});

export const slackFileConversations = (file: SlackFile): string[] => [
  ...(file.channels ?? []),
  ...(file.groups ?? []),
  ...(file.ims ?? []),
];

const wordsOf = (text: string): string[] =>
  text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1);

const wordsMatch = (asked: string, named: string): boolean =>
  asked === named ||
  (Math.min(asked.length, named.length) >= SLACK_FILE_WORD_PREFIX_MIN &&
    (named.startsWith(asked) || asked.startsWith(named)));

export const slackFileNameMatches = (file: SlackFile, queries: string[]): boolean => {
  const named = [file.name, file.title].flatMap((text) => wordsOf((text ?? '').replace(SLACK_FILE_EXTENSION, '')));
  return queries.some((query) => wordsOf(query).some((word) => named.some((name) => wordsMatch(word, name))));
};

export const slackFileShareOf = (file: SlackFile, conversationId: string): SlackFileShare | null =>
  file.shares?.public?.[conversationId]?.[0] ?? file.shares?.private?.[conversationId]?.[0] ?? null;

export const slackFileTypeOf = (file: SlackFile): SlackFileType | null => {
  if (file.mimetype?.startsWith('image/')) return 'image';
  const extension = file.name?.match(SLACK_FILE_EXTENSION)?.[1].toLowerCase();
  if (extension) return Object.hasOwn(GMAIL_FILE_TYPES, extension) ? (extension as GmailFileType) : null;
  const byMime = Object.entries(GMAIL_FILE_TYPES).find(([, mime]) => mime === file.mimetype)?.[0];
  return (byMime as GmailFileType | undefined) ?? null;
};

const slackFileHref = (address: string | undefined): string | null => {
  if (!address) return null;
  try {
    const url = new URL(address);
    const plain = url.protocol === 'https:' && !url.port && !url.username && !url.password;
    return plain && url.hostname === SLACK_FILES_HOST ? url.href : null;
  } catch {
    return null;
  }
};

export const slackFileOriginUrl = (address: string): string | null => {
  const href = slackFileHref(address);
  if (!href) return null;
  const url = new URL(href);
  url.hostname = SLACK_FILES_ORIGIN_HOST;
  return url.href;
};

const isSlackHosted = (file: SlackFile): boolean =>
  !file.is_external &&
  !file.is_hidden_by_limit &&
  file.mode !== 'external' &&
  file.mode !== 'tombstone' &&
  file.file_access !== SLACK_FILE_CHECK_INFO;

export const slackFileUrl = (file: SlackFile): string | null => {
  const type = slackFileTypeOf(file);
  if (!type || !isSlackHosted(file)) return null;
  const small = (file.size ?? Infinity) <= SLACK_FILE_MAX_BYTES;
  if (type !== 'image') return small ? slackFileHref(file.url_private_download ?? file.url_private) : null;

  const readable = (SLACK_FILE_IMAGE_TYPES as readonly string[]).includes(file.mimetype ?? '');
  const original = small && readable ? slackFileHref(file.url_private) : null;
  return original ?? SLACK_FILE_IMAGE_THUMBS.map((thumb) => slackFileHref(file[thumb])).find(Boolean) ?? null;
};

const fileHeadOf = (base64: string): string | null => {
  try {
    return atob(base64.slice(0, 16));
  } catch {
    return null;
  }
};

export const slackImageTypeOf = (base64: string): string | null => {
  const head = fileHeadOf(base64);
  if (head?.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (head?.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (head?.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
};

export const isSlackFileBody = (file: SlackFile, base64: string): boolean => {
  const head = fileHeadOf(base64);
  const type = slackFileTypeOf(file);
  if (!head) return false;
  if (type === 'image') return slackImageTypeOf(base64) !== null;
  if (type === 'pdf') return head.startsWith('%PDF');
  return !/^\s*<(!doctype|html)/i.test(head);
};

const fileLabelText = (text: string | undefined): string => cleanFileName(text ?? '').replace(/[[\]"]/g, '');

export const slackFileName = (file: SlackFile): string =>
  fileLabelText(file.name) || fileLabelText(file.title) || 'unnamed file';

export const slackFileLine = (file: SlackFile): string => {
  const name = slackFileName(file);
  const title = fileLabelText(file.title);
  const kind = fileLabelText(file.pretty_type) || fileLabelText(file.filetype) || 'file';
  return `${SLACK_FILE_LABEL} "${name}"${title && title !== name ? `, titled "${title}"` : ''}, ${kind}]`;
};

const previewText = (text: string | undefined): string =>
  (text ?? '')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .replace(/[[\]"]/g, '')
    .trim()
    .slice(0, SLACK_PREVIEW_TEXT_MAX);

const previewHost = (address: string | undefined): string | null => {
  try {
    return new URL(address ?? '').hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
};

const slackPreviewLine = (attachment: SlackAttachment): string => {
  const host = previewHost(attachment.from_url);
  const title = previewText(attachment.title);
  const text = previewText(attachment.text);
  if (!host || attachment.is_msg_unfurl || attachment.is_reply_unfurl || (!title && !text)) return '';
  const author = [attachment.author_name, attachment.author_subname].map(previewText).filter(Boolean).join(' ');
  const parts = [host, author && `by ${author}`, title && `titled "${title}"`, text && `saying "${text}"`];
  return `${SLACK_PREVIEW_LABEL} ${parts.filter(Boolean).join(', ')}]`;
};

export const slackMessageText = (message: SlackMessage): string =>
  [
    ...(message.files ?? []).map(slackFileLine),
    message.text?.trim() ?? '',
    ...(message.attachments ?? []).map(slackPreviewLine).filter(Boolean).slice(0, SLACK_PREVIEWS_MAX),
  ]
    .filter(Boolean)
    .join('\n');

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

  const text = markSubjectMentions(slackMessageText(message), userId)
    .replace(/\s*\n\s*\n\s*/g, '\n')
    .trim();
  if (!text) return null;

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
    ...((conversation.is_im || conversation.is_mpim) && { conversation: `slack-${conversation.id}` }),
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
