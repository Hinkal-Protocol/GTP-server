import { CHECK_DEPTH, type CheckDepth, HIDDEN_CODE } from '@gtp/shared';
import type { EvidenceEvent } from '@/types';
import {
  ADDRESS_NAME,
  BRACKETED_CONTACT,
  CARD_SHAPES,
  CODE_NAME,
  CODE_TOKEN,
  CVE_ID,
  EMAIL_ADDRESS,
  IBAN_SHAPE,
  ISO_DATE_LENGTH,
  LINK_PARTS,
  LINK_START,
  LONG_RUN,
  SECRET_TOPIC,
  SECRET_VALUES,
  SECRETS,
  SENTENCE_START,
  SUBJECT_FALLBACK,
  SUBJECT_PLACEHOLDER,
  TOKEN_END,
  WEB_LINK,
} from '@/constants';

const matchesSecret = (text: string, asked: string): boolean => {
  const askedRuns = new Set(asked.match(LONG_RUN));
  const unexplained = text.replace(LONG_RUN, (run) => (askedRuns.has(run) || CODE_NAME.test(run) ? '' : run));
  return SECRETS.some((pattern) => pattern.test(unexplained));
};

const holdsLabelledSecret = (text: string): boolean => SECRET_VALUES.some((pattern) => pattern.test(text));

const isCardNumber = (text: string): boolean => {
  const digits = [...text.replace(/\D/g, '')].reverse().map(Number);
  const checksum = digits.reduce((sum, digit, index) => {
    const value = index % 2 ? digit * 2 : digit;
    return sum + (value > 9 ? value - 9 : value);
  }, 0);
  return checksum % 10 === 0;
};

const withoutSeparators = (text: string): string => text.replace(/[\s-]/g, '');

const isIban = (text: string): boolean => {
  const code = withoutSeparators(text);
  const digits = `${code.slice(4)}${code.slice(0, 4)}`.replace(/[A-Z]/g, (letter) => String(parseInt(letter, 36)));
  return [...digits].reduce((rest, digit) => (rest * 10 + Number(digit)) % 97, 0) === 1;
};

const isAsked = (number: string, asked: string): boolean =>
  withoutSeparators(asked).includes(withoutSeparators(number));

const withoutAccountNumbers = (text: string, asked: string): string =>
  CARD_SHAPES.reduce(
    (shown, shape) =>
      shown.replace(shape, (match) => (isCardNumber(match) && !isAsked(match, asked) ? HIDDEN_CODE : match)),
    text.replace(IBAN_SHAPE, (match) => (isIban(match) && !isAsked(match, asked) ? HIDDEN_CODE : match)),
  );

const hideCode = (token: string, asked: string): string =>
  matchesSecret(token.replace(ADDRESS_NAME, ''), asked) ? `${HIDDEN_CODE}${token.match(TOKEN_END)?.[0] ?? ''}` : token;

const withoutCodes = (text: string, asked: string): string =>
  withoutAccountNumbers(text, asked).replace(CODE_TOKEN, (token) =>
    LINK_START.test(token) ? token.replace(LINK_PARTS, (part) => hideCode(part, asked)) : hideCode(token, asked),
  );

export const isWithheldEvent = (event: EvidenceEvent): boolean => {
  const text = [event.rationale, event.quote, event.source_item, event.topic, event.establishes, event.item]
    .filter(Boolean)
    .join('\n');
  return SECRET_TOPIC.test(text) || holdsLabelledSecret(text);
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

const withoutContacts = (text: string): string =>
  text
    .replace(BRACKETED_CONTACT, '')
    .replace(EMAIL_ADDRESS, (_address, domain: string) => `a ${domain.toLowerCase()} address`)
    .replace(WEB_LINK, 'a link');

const withoutCveIds = (text: string, asked: string): string => {
  const askedIds = new Set(asked.toUpperCase().match(CVE_ID));
  return text.replace(CVE_ID, (id) => (askedIds.has(id.toUpperCase()) ? id : 'CVE'));
};

const forDepth = (text: string, asked: string, depth?: CheckDepth): string =>
  depth === CHECK_DEPTH.inDepth ? text : withoutCveIds(withoutContacts(text), asked);

const sentencesOf = (paragraph: string): string[] => paragraph.split(/(?<=[.!?])\s+/);

export const hidesDetails = (text: string, depth?: CheckDepth, asked = ''): boolean => {
  const shown = forDepth(text, asked, depth);
  return (
    shown.includes(HIDDEN_CODE) ||
    withoutCodes(shown, asked) !== shown ||
    shown.split(/\n+/).flatMap(sentencesOf).some(holdsLabelledSecret)
  );
};

// The model is told never to write these; this is the safety net. A key, card number or IBAN is hidden in place, and a
// sentence holding a labelled secret is dropped whole, as the words around it can give it away.
export const sanitizeText = (text: string, depth?: CheckDepth, asked = ''): string =>
  forDepth(text, asked, depth)
    .split(/\n+/)
    .map((paragraph) =>
      sentencesOf(paragraph)
        .filter((sentence) => !holdsLabelledSecret(sentence))
        .map((sentence) => withoutCodes(sentence, asked))
        .join(' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n');
