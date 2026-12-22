import { type QuestionPart, SHARPEN_KIND, type SharpenedQuestion } from '@gtp/shared';
import { Gemini } from '@/API';
import { Logger } from '@/functions/utils';
import {
  GEMINI_MODEL,
  QUESTION_BREAK_PATTERN,
  SHARPEN_ADDED_PATTERN,
  SHARPEN_MAX_TOKENS,
  SHARPEN_PROMPT,
  SHARPEN_STRAY_MARKER,
} from '@/constants';

interface SharpenReply {
  kind?: unknown;
  suggestion?: unknown;
  reason?: unknown;
  questions?: unknown;
  files?: unknown;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

const comparable = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[?.!,\s]+/g, ' ')
    .trim();

const clear = (question: string): SharpenedQuestion => ({
  kind: SHARPEN_KIND.clear,
  parts: [{ text: question, added: false }],
  reason: '',
});

const failed = (question: string): SharpenedQuestion => ({
  kind: SHARPEN_KIND.failed,
  parts: [{ text: question, added: false }],
  reason: '',
});

const partsOf = (suggestion: string): QuestionPart[] => {
  const parts: QuestionPart[] = [];
  let kept = 0;
  for (const match of suggestion.matchAll(SHARPEN_ADDED_PATTERN)) {
    if (match.index > kept) parts.push({ text: suggestion.slice(kept, match.index), added: false });
    parts.push({ text: match[1], added: true });
    kept = match.index + match[0].length;
  }
  if (kept < suggestion.length) parts.push({ text: suggestion.slice(kept), added: false });
  return parts
    .map((part) => ({ ...part, text: part.text.replace(SHARPEN_STRAY_MARKER, '') }))
    .filter((part) => part.text);
};

const plain = (parts: QuestionPart[]): string => parts.map((part) => part.text).join('');

const splitFilesOf = (reply: SharpenReply, questions: unknown[], count: number): boolean[] | null => {
  const flags = Array.isArray(reply.files) ? reply.files : [];
  if (flags.length !== questions.length) return null;
  const kept = flags.filter((_, index) => text(questions[index]));
  return kept.some((flag) => flag === true) ? kept.slice(0, count).map((flag) => flag === true) : null;
};

const fromReply = (question: string, reply: SharpenReply, withFiles: boolean): SharpenedQuestion => {
  if (reply.kind === SHARPEN_KIND.offTopic) return { kind: SHARPEN_KIND.offTopic, parts: [], reason: '' };
  if (reply.kind === SHARPEN_KIND.multiple) {
    const questions = Array.isArray(reply.questions) ? reply.questions : [];
    const split = questions.map(text).filter(Boolean);
    const splitFiles = withFiles ? splitFilesOf(reply, questions, split.length) : null;
    if (split.length > 1 && (!withFiles || splitFiles))
      return { kind: SHARPEN_KIND.multiple, parts: [], reason: '', split, ...(splitFiles && { splitFiles }) };
  }

  if (reply.kind === SHARPEN_KIND.clear || reply.kind === SHARPEN_KIND.multiple) return clear(question);
  if (reply.kind !== SHARPEN_KIND.suggestion) return failed(question);
  const parts = partsOf(text(reply.suggestion));
  const unchanged = comparable(plain(parts)) === comparable(question);
  if (!parts.length || unchanged) return clear(question);
  return { kind: SHARPEN_KIND.suggestion, parts, reason: text(reply.reason) };
};

export const sharpenQuestion = async (question: string, files: string[] = []): Promise<SharpenedQuestion> => {
  try {
    const lines = question.replace(QUESTION_BREAK_PATTERN, '\n');
    const reply = await new Gemini().chat({
      model: GEMINI_MODEL,
      feature: 'sharpen',
      max_tokens: SHARPEN_MAX_TOKENS,
      system: SHARPEN_PROMPT,
      content: files.length > 0 ? `FILES: ${files.join(', ')}\n\nQUESTION: ${lines}` : lines,
      json: true,
    });
    if (!reply) return failed(question);
    const parsed = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as SharpenReply;
    return fromReply(question, parsed, files.length > 0);
  } catch (error) {
    Logger.error('Suggesting a sharper question failed; keeping the question as asked:', error);
    return failed(question);
  }
};
