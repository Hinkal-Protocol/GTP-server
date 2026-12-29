import { CHECK_DEPTH, type CheckDepth } from '@gtp/shared';
import type { EvidenceEvent } from '@/types';
import {
  BRACKETED_CONTACT,
  CODE_NAME,
  CVE_ID,
  DIGIT_RUN,
  EMAIL_ADDRESS,
  ISO_DATE_LENGTH,
  LONG_RUN,
  MIN_PHONE_DIGITS,
  PHONE_LIKE,
  SECRET_TOPIC,
  SECRET_VALUES,
  SECRETS,
  SENTENCE_START,
  SUBJECT_FALLBACK,
  SUBJECT_PLACEHOLDER,
  WEB_LINK,
} from '@/constants';

const matchesSecret = (text: string, asked: string): boolean => {
  const askedRuns = new Set(asked.match(LONG_RUN));
  const unexplained = text.replace(LONG_RUN, (run) => (askedRuns.has(run) || CODE_NAME.test(run) ? '' : run));
  return SECRETS.some((pattern) => pattern.test(unexplained));
};

export const isWithheldEvent = (event: EvidenceEvent, depth?: CheckDepth, asked = ''): boolean => {
  const text = [event.rationale, event.quote, event.source_item, event.topic, event.establishes, event.item]
    .filter(Boolean)
    .join('\n');
  if (SECRET_TOPIC.test(text) || SECRET_VALUES.some((pattern) => pattern.test(text))) return true;
  return depth === CHECK_DEPTH.inDepth && matchesSecret(text, asked);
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

const digitsOf = (text: string): string => text.replace(/\D/g, '');

const askedNumbers = (asked: string): Set<string> =>
  new Set(
    [...(asked.match(PHONE_LIKE) ?? []), ...(asked.match(DIGIT_RUN) ?? [])]
      .map(digitsOf)
      .filter((digits) => digits.length >= MIN_PHONE_DIGITS),
  );

const withoutContacts = (text: string): string =>
  text
    .replace(BRACKETED_CONTACT, '')
    .replace(EMAIL_ADDRESS, (_address, domain: string) => `a ${domain.toLowerCase()} address`)
    .replace(WEB_LINK, 'a link');

const withoutCveIds = (text: string, asked: string): string => {
  const askedIds = new Set(asked.toUpperCase().match(CVE_ID));
  return text.replace(CVE_ID, (id) => (askedIds.has(id.toUpperCase()) ? id : 'CVE'));
};

const holdsSecret = (sentence: string, asked: string, numbers: Set<string>): boolean =>
  matchesSecret(sentence, asked) ||
  SECRET_VALUES.some((pattern) => pattern.test(sentence)) ||
  (
    sentence
      .replace(CVE_ID, '')
      .replace(DIGIT_RUN, (run) => (numbers.has(run) ? '' : run))
      .match(PHONE_LIKE) ?? []
  ).some((match) => {
    const digits = digitsOf(match);
    return digits.length >= MIN_PHONE_DIGITS && !numbers.has(digits);
  });

// The model is told never to write these; this is the safety net, and it never leaves a visible gap in the text.
export const sanitizeText = (text: string, depth?: CheckDepth, asked = ''): string => {
  const numbers = askedNumbers(asked);
  return (depth === CHECK_DEPTH.inDepth ? text : withoutCveIds(withoutContacts(text), asked))
    .split(/\n+/)
    .map((paragraph) =>
      paragraph
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !holdsSecret(sentence, asked, numbers))
        .join(' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n');
};
