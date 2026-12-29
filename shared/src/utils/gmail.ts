import {
  EMAIL_MAX_TEXT,
  EMAIL_QUOTED_LABEL,
  EMAIL_QUOTED_MAX,
  GMAIL_ATTACHMENT_MAX_BYTES,
  GMAIL_DRAFT_LABEL,
  GMAIL_FILE_TYPES,
  GMAIL_FORWARD_SUBJECT_PATTERN,
  GMAIL_IMAGE_NAME,
  GMAIL_INLINE_IMAGE_MIN_BYTES,
  GMAIL_QUOTED_REPLY_PATTERN,
  GMAIL_SENT_LABEL,
  GMAIL_THREAD_URL,
  SLACK_FILE_IMAGE_TYPES,
} from '../constants';
import { decodeBase64Url, normalizeBody, splitAddresses } from './text';
import type { EvidenceItem, GmailFilePart, GmailFileType, GmailHeader, GmailMessage, GmailPart } from '../types';

export const gmailHeader = (message: GmailMessage, name: string): string =>
  message.payload?.headers?.find((entry) => entry.name.toLowerCase() === name.toLowerCase())?.value ?? '';

const extractBody = (part: GmailPart | undefined): string => {
  if (!part) return '';

  if (part.mimeType === 'text/plain' && part.body?.data) return decodeBase64Url(part.body.data);

  if (part.parts) {
    for (const child of part.parts) {
      const text = extractBody(child);
      if (text) return text;
    }
  }

  if (part.mimeType === 'text/html' && part.body?.data) {
    // Block tags become line breaks so "On ... wrote:" starts a line and the quoted part is found as in plain text.
    // Patterns stop at the next "<" or run to the end once, so crafted HTML cannot make them rescan (quadratic time).
    return decodeBase64Url(part.body.data)
      .replace(/<(style|script)\b[\s\S]*?(?:<\/\1>|$)/gi, '')
      .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d|blockquote|\/blockquote)\b[^<>]*>/gi, '\n')
      .replace(/<[^<>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&amp;/gi, '&');
  }

  return '';
};

// The sender's own text, then the start of the message it quotes, labelled so it is never read as the sender's words.
const bodyWithQuoted = (text: string, forwarded: boolean): string => {
  const cut = text.search(GMAIL_QUOTED_REPLY_PATTERN);
  if (cut <= 0) return normalizeBody(text, EMAIL_MAX_TEXT);
  const own = normalizeBody(text.slice(0, cut), EMAIL_MAX_TEXT);
  const quoted = normalizeBody(
    text.slice(cut).replace(/^[^\S\n]*>+ ?/gm, ''),
    forwarded ? EMAIL_MAX_TEXT : EMAIL_QUOTED_MAX,
  );
  return own && quoted ? `${own}\n\n${EMAIL_QUOTED_LABEL}\n${quoted}` : own;
};

// By extension first, as mail clients often send documents as application/octet-stream.
const fileTypeOf = (part: GmailPart): GmailFilePart['type'] | null => {
  const extension = part.filename?.toLowerCase().split('.').pop() ?? '';
  if (Object.hasOwn(GMAIL_FILE_TYPES, extension)) return extension as GmailFileType;
  const isImage = (SLACK_FILE_IMAGE_TYPES as readonly string[]).includes(part.mimeType ?? '');
  if (isImage || GMAIL_IMAGE_NAME.test(part.filename ?? '')) return 'image';
  const byMime = Object.entries(GMAIL_FILE_TYPES).find(([, mime]) => mime === part.mimeType)?.[0];
  return (byMime as GmailFileType | undefined) ?? null;
};

const isLogo = (part: GmailPart): boolean => {
  const disposition = part.headers?.find(({ name }) => name.toLowerCase() === 'content-disposition')?.value ?? '';
  return !/^\s*attachment/i.test(disposition) && (part.body?.size ?? 0) < GMAIL_INLINE_IMAGE_MIN_BYTES;
};

// Attachments of a readable type, small enough to prove and read.
export const gmailFileParts = (part: GmailPart | undefined): GmailFilePart[] => {
  if (!part) return [];
  const type = fileTypeOf(part);
  const readable = type && !(type === 'image' && isLogo(part));
  const own: GmailFilePart[] =
    readable && part.filename && part.body?.attachmentId && (part.body.size ?? 0) <= GMAIL_ATTACHMENT_MAX_BYTES
      ? [{ attachmentId: part.body.attachmentId, filename: part.filename, size: part.body.size ?? 0, type }]
      : [];
  return [...own, ...(part.parts ?? []).flatMap(gmailFileParts)];
};

export const gmailMessageToEvidence = (message: GmailMessage): EvidenceItem | null => {
  if (message.labelIds?.includes(GMAIL_DRAFT_LABEL)) return null;
  const direction = message.labelIds?.includes(GMAIL_SENT_LABEL) ? 'authored' : 'received';
  const text = bodyWithQuoted(
    extractBody(message.payload) || message.snippet || '',
    GMAIL_FORWARD_SUBJECT_PATTERN.test(gmailHeader(message, 'Subject')),
  );
  // An email that only carries a document is still kept, so its attachments have an email to belong to.
  const body = text || (gmailFileParts(message.payload).length ? '(No text; the email only carries attachments.)' : '');
  if (!body) return null;

  return {
    // Gmail ids belong to one mailbox. The Message-ID header is the same in every copy of an email, so it dedupes across mailboxes.
    id: gmailHeader(message, 'Message-ID') || message.id,
    provider: 'gmail',
    kind: 'email',
    direction,
    title: gmailHeader(message, 'Subject') || '(no subject)',
    body,
    participants:
      direction === 'authored'
        ? splitAddresses(gmailHeader(message, 'To'))
        : splitAddresses(gmailHeader(message, 'From')),
    to: splitAddresses(gmailHeader(message, 'To')),
    cc: splitAddresses(gmailHeader(message, 'Cc')),
    at: new Date(Number(message.internalDate ?? Date.now())).toISOString(),
    url: `${GMAIL_THREAD_URL}${message.threadId}`,
    thread: `gmail-${message.threadId}`,
  };
};

export const gmailMessageToHeader = (message: GmailMessage): GmailHeader => ({
  id: message.id,
  from: gmailHeader(message, 'From'),
  to: gmailHeader(message, 'To'),
  subject: gmailHeader(message, 'Subject'),
  date: new Date(Number(message.internalDate ?? 0)).toISOString(),
  snippet: message.snippet ?? '',
});
