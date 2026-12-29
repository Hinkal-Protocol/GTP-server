import {
  CHAT_TITLE_MAX_LENGTH,
  EVIDENCE_MAX_TEXT,
  FILE_NAME_MAX_LENGTH,
  SUMMARY_ALWAYS_JOIN_END,
  SUMMARY_CONTINUATION,
  SUMMARY_LEAD_MIN_WORDS,
  SUMMARY_LEADING_REFS,
  SUMMARY_REF,
  SUMMARY_REF_BEFORE_STOP,
  SUMMARY_REF_GROUP,
  SUMMARY_SUFFIX_END,
} from '../constants';

export const normalizeBody = (text: string, max = EVIDENCE_MAX_TEXT): string =>
  text
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);

const piecesOf = (line: string, max: number): string[] =>
  Array.from({ length: Math.ceil(line.length / max) }, (_, index) => line.slice(index * max, (index + 1) * max));

export const splitText = (text: string, max = EVIDENCE_MAX_TEXT): string[] =>
  text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .flatMap((line) => piecesOf(line, max))
    .reduce<string[]>((pieces, line) => {
      const last = pieces[pieces.length - 1];
      if (last !== undefined && last.length + line.length < max) pieces[pieces.length - 1] = `${last}\n${line}`;
      else pieces.push(line);
      return pieces;
    }, []);

export const splitAddresses = (value: string): string[] =>
  value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

export const decodeBase64Url = (data: string): string => {
  const binary = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
};

export const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

export const cleanFileName = (name: string): string =>
  name
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FILE_NAME_MAX_LENGTH);

export const cleanChatTitle = (title: string): string | null =>
  title.replace(/\s+/g, ' ').trim().slice(0, CHAT_TITLE_MAX_LENGTH).trim() || null;

export const singleRefs = (text: string): string =>
  text.replace(SUMMARY_REF_GROUP, (_group, list: string) =>
    list
      .split(',')
      .map((ref) => `{${ref.trim()}}`)
      .join(''),
  );

export const withoutRefs = (text: string): string =>
  singleRefs(text).replace(SUMMARY_REF_BEFORE_STOP, '.$1').replace(SUMMARY_REF, '');

const unclosed = (text: string): boolean =>
  (text.match(/\(/g)?.length ?? 0) > (text.match(/\)/g)?.length ?? 0) ||
  (text.match(/\[/g)?.length ?? 0) > (text.match(/\]/g)?.length ?? 0);

// A company suffix can end a sentence, so it joins only when the next piece plainly carries on, as in "Inc. (" or "Inc. {1}.".
const continues = (last: string, next: string): boolean =>
  unclosed(last) ||
  SUMMARY_ALWAYS_JOIN_END.test(last) ||
  (SUMMARY_SUFFIX_END.test(last) && SUMMARY_CONTINUATION.test(next));

export const sentencesOf = (text: string, language?: string): string[] => {
  const segments =
    typeof Intl.Segmenter === 'function'
      ? [...new Intl.Segmenter(language || undefined, { granularity: 'sentence' }).segment(text)].map(
          (part) => part.segment,
        )
      : [text];
  return segments.reduce<string[]>((sentences, segment) => {
    const last = sentences.at(-1);
    if (last !== undefined && continues(last, segment)) {
      sentences[sentences.length - 1] = last + segment;
    } else sentences.push(segment);
    return sentences;
  }, []);
};

export const splitSummary = (summary: string, language: string): { lead: string; body: string[] } => {
  const paragraphs = summary
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const [first = '', ...rest] = paragraphs;
  const [head = first, next = ''] = sentencesOf(first, language);
  const opening = head.trim().split(/\s+/).length < SUMMARY_LEAD_MIN_WORDS ? head + next : head;
  const [openingRefs = ''] = first.slice(opening.length).match(SUMMARY_LEADING_REFS) ?? [];
  const lead = opening + openingRefs;
  return { lead: lead.trim(), body: [first.slice(lead.length).trim(), ...rest].filter(Boolean) };
};

export const renumberRefs = (text: string, kept: (number | null)[]): string =>
  singleRefs(text).replace(SUMMARY_REF, (mark, ref: string) => {
    const to = kept[Number(ref) - 1];
    return to ? mark.replace(ref, String(to)) : '';
  });

export const comparableName = (name: string): string => name.replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim();
