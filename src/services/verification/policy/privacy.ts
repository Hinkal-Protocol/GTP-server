import { CHECK_DEPTH, type CheckDepth } from '@gtp/shared';
import type { EvidenceEvent } from '@/types';
import {
  AGREEMENT,
  BRACKETED_CONTACT,
  BREACH,
  CONFIDENTIAL_TOPIC,
  EMAIL_ADDRESS,
  ISO_DATE_LENGTH,
  MIN_PHONE_DIGITS,
  PHONE_LIKE,
  SECRET_TOPIC,
  SECRETS,
  SECURITY_CONTEXT,
  SENTENCE_START,
  SUBJECT_FALLBACK,
  SUBJECT_PLACEHOLDER,
  WEB_LINK,
} from '@/constants';

export const isWithheldEvent = (event: EvidenceEvent, depth?: CheckDepth): boolean => {
  const text = [event.rationale, event.quote, event.source_item, event.topic, event.establishes, event.item]
    .filter(Boolean)
    .join(' ');
  if (depth === CHECK_DEPTH.inDepth) return SECRET_TOPIC.test(text) || SECRETS.some((pattern) => pattern.test(text));
  const source = [event.quote, event.source_item].filter(Boolean).join(' ');
  return (
    CONFIDENTIAL_TOPIC.test(text) || (BREACH.test(text) && (!AGREEMENT.test(source) || SECURITY_CONTEXT.test(text)))
  );
};

export const excludedLine = (exclusions = ''): string =>
  exclusions
    ? `EXCLUDED: ${JSON.stringify(exclusions)}\nTODAY: ${new Date().toISOString().slice(0, ISO_DATE_LENGTH)}`
    : '';

const fallbackAt = (text: string, offset: number): string =>
  SENTENCE_START.test(text.slice(0, offset))
    ? SUBJECT_FALLBACK.charAt(0).toUpperCase() + SUBJECT_FALLBACK.slice(1)
    : SUBJECT_FALLBACK;

export const withSubjectName = (text: string, subjectName?: string): string =>
  text.replace(SUBJECT_PLACEHOLDER, (_placeholder: string, offset: number) => subjectName || fallbackAt(text, offset));

const digitCount = (text: string): number => text.replace(/\D/g, '').length;

const withoutContacts = (text: string): string =>
  text
    .replace(BRACKETED_CONTACT, '')
    .replace(EMAIL_ADDRESS, (_address, domain: string) => `a ${domain.toLowerCase()} address`)
    .replace(WEB_LINK, 'a link');

const holdsSecret = (sentence: string): boolean =>
  SECRETS.some((pattern) => pattern.test(sentence)) ||
  (sentence.match(PHONE_LIKE) ?? []).some((match) => digitCount(match) >= MIN_PHONE_DIGITS);

// The model is told never to write these; this is the safety net, and it never leaves a visible gap in the text.
export const sanitizeText = (text: string, depth?: CheckDepth): string =>
  (depth === CHECK_DEPTH.inDepth ? text : withoutContacts(text))
    .split(/\n+/)
    .map((paragraph) =>
      paragraph
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !holdsSecret(sentence))
        .join(' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n');
