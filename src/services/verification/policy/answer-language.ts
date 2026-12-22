import {
  ANSWER_FOREIGN_SCRIPT_MAX_SHARE,
  ANSWER_QUESTION_SCRIPT_MIN_SHARE,
  ANSWER_SCRIPT_MIN_QUESTION_LETTERS,
  ANSWER_SCRIPT_MIN_SHARE,
} from '@/constants';

const SCRIPTS: [string, RegExp][] = [
  ['Latin', /\p{Script=Latin}/u],
  ['Georgian', /\p{Script=Georgian}/u],
  ['Armenian', /\p{Script=Armenian}/u],
  ['Cyrillic', /\p{Script=Cyrillic}/u],
  ['Greek', /\p{Script=Greek}/u],
  ['Arabic', /\p{Script=Arabic}/u],
  ['Hebrew', /\p{Script=Hebrew}/u],
  ['Devanagari', /\p{Script=Devanagari}/u],
  ['Bengali', /\p{Script=Bengali}/u],
  ['Tamil', /\p{Script=Tamil}/u],
  ['Telugu', /\p{Script=Telugu}/u],
  ['Gujarati', /\p{Script=Gujarati}/u],
  ['Gurmukhi', /\p{Script=Gurmukhi}/u],
  ['Kannada', /\p{Script=Kannada}/u],
  ['Malayalam', /\p{Script=Malayalam}/u],
  ['Thai', /\p{Script=Thai}/u],
  ['Myanmar', /\p{Script=Myanmar}/u],
  ['Khmer', /\p{Script=Khmer}/u],
  ['Ethiopic', /\p{Script=Ethiopic}/u],
  ['Hangul', /\p{Script=Hangul}/u],
  ['CJK', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u],
];

const letterCounts = (text: string): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const letter of text.match(/\p{L}/gu) ?? []) {
    const script = SCRIPTS.find(([, pattern]) => pattern.test(letter))?.[0] ?? 'Other';
    counts.set(script, (counts.get(script) ?? 0) + 1);
  }
  return counts;
};

const total = (counts: Map<string, number>): number => [...counts.values()].reduce((sum, count) => sum + count, 0);

const questionScript = (counts: Map<string, number>): string => {
  const [top] = [...counts.entries()].filter(([name]) => name !== 'Latin').sort((a, b) => b[1] - a[1]);
  return top && top[1] / total(counts) >= ANSWER_QUESTION_SCRIPT_MIN_SHARE ? top[0] : 'Latin';
};

// Latin is left out of the foreign share: names of people, companies and tools are often written in it in any language.
export const isInOtherScript = (question: string, answer: string): boolean => {
  const asked = letterCounts(question);
  if (total(asked) < ANSWER_SCRIPT_MIN_QUESTION_LETTERS) return false;
  const script = questionScript(asked);
  const written = letterCounts(answer);
  const letters = total(written);
  if (!letters) return false;
  const foreign = [...written.entries()]
    .filter(([name]) => name !== script && name !== 'Latin')
    .reduce((sum, [, count]) => sum + count, 0);
  return (
    (written.get(script) ?? 0) / letters < ANSWER_SCRIPT_MIN_SHARE ||
    foreign / letters > ANSWER_FOREIGN_SCRIPT_MAX_SHARE
  );
};
