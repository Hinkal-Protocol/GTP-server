import {
  CHAT_TITLE_MAX_LENGTH,
  EVIDENCE_MAX_TEXT,
  FILE_NAME_MAX_LENGTH,
  SUMMARY_REF,
  SUMMARY_REF_GROUP,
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

export const withoutRefs = (text: string): string => singleRefs(text).replace(SUMMARY_REF, '');

export const renumberRefs = (text: string, kept: (number | null)[]): string =>
  singleRefs(text).replace(SUMMARY_REF, (mark, ref: string) => {
    const to = kept[Number(ref) - 1];
    return to ? mark.replace(ref, String(to)) : '';
  });

export const comparableName = (name: string): string => name.replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim();
