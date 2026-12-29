import { createHash } from 'node:crypto';
import { CHAT_COPY, CHAT_COPY_COUNTED, CHAT_COPY_SOURCE_LANGUAGE, type ChatCopy, copyPlaceholders } from '@gtp/shared';
import { Gemini } from '@/API';
import {
  CHAT_COPY_CHUNK_SIZE,
  CHAT_COPY_FAILURE_COOLDOWN_MS,
  CHAT_COPY_MAX_TOKENS,
  CHAT_COPY_MIN_COVERAGE,
  CHAT_COPY_NOTES,
  CHAT_COPY_PROMPT,
  CHAT_COPY_RETRIES,
  GEMINI_MODEL,
} from '@/constants';
import { Logger } from '@/functions/utils';
import { ChatCopyModel } from '@/models';

const SOURCE = createHash('sha256')
  .update(JSON.stringify([CHAT_COPY, CHAT_COPY_NOTES, CHAT_COPY_PROMPT('')]))
  .digest('hex');
const languageNames = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
const translating = new Map<string, Promise<ChatCopy | null>>();
const failedAt = new Map<string, number>();

type CopyLines = Partial<Record<keyof typeof CHAT_COPY, string>>;

export const languageCode = (value: unknown): string => {
  const code = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return /^[a-z]{2}$/.test(code) && languageNames.of(code) ? code : '';
};

export const languageName = (code: string): string => languageNames.of(code) ?? code;

const placeholders = (text: string, countOptional: boolean): string =>
  copyPlaceholders(text)
    .filter((placeholder) => !countOptional || placeholder !== 'count')
    .join();

const fits = (line: unknown, english: string, countOptional = false): line is string =>
  typeof line === 'string' &&
  Boolean(line.trim()) &&
  placeholders(line, countOptional) === placeholders(english, countOptional);

const pluralCategories = (language: string): Intl.LDMLPluralRule[] => {
  const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
  return categories.some((category) => category !== 'one' && category !== 'other') ? categories : [];
};

const fittingPlurals = (translated: unknown, language: string): ChatCopy['plurals'] => {
  const categories = pluralCategories(language);
  if (!categories.length) return undefined;
  const plurals = (translated ?? {}) as Record<string, Record<string, unknown> | undefined>;
  const forms = CHAT_COPY_COUNTED.flatMap((key) => {
    const lines = categories.map((category) => [category, plurals[key]?.[category]] as const);
    return lines.every(([, line]) => fits(line, CHAT_COPY[key], true))
      ? [[key, Object.fromEntries(lines.map(([category, line]) => [category, String(line).trim()]))]]
      : [];
  });
  return forms.length ? Object.fromEntries(forms) : undefined;
};

const fittingLines = (translated: Record<string, unknown>): CopyLines =>
  Object.fromEntries(
    Object.entries(CHAT_COPY).flatMap(([key, english]) => {
      const line = translated[key];
      return fits(line, english, key.endsWith('One')) ? [[key, line.trim()]] : [];
    }),
  );

const withEnglish = (lines: CopyLines, plurals: ChatCopy['plurals']): ChatCopy => {
  const copy: ChatCopy = { ...CHAT_COPY, ...lines };
  return plurals && Object.keys(plurals).length ? { ...copy, plurals } : copy;
};

const fitting = (translated: unknown, language: string): ChatCopy => {
  const lines = (translated ?? {}) as Record<string, unknown>;
  return withEnglish(fittingLines(lines), fittingPlurals(lines.plurals, language));
};

const picked = <T>(from: Record<string, T>, keys: string[]): Record<string, T> =>
  Object.fromEntries(keys.filter((key) => key in from).map((key) => [key, from[key]]));

const translateLines = async (language: string, keys: string[]): Promise<Record<string, unknown>> => {
  const categories = pluralCategories(language);
  const counted = CHAT_COPY_COUNTED.filter((key) => keys.includes(key));
  const reply = await new Gemini().chat({
    model: GEMINI_MODEL,
    feature: 'chat-copy',
    max_tokens: CHAT_COPY_MAX_TOKENS,
    system: CHAT_COPY_PROMPT(languageName(language)),
    content: [
      `LINES: ${JSON.stringify(picked(CHAT_COPY, keys))}`,
      `NOTES: ${JSON.stringify(picked(CHAT_COPY_NOTES, keys))}`,
      categories.length > 0 &&
        counted.length > 0 &&
        `PLURALS: ${JSON.stringify(Object.fromEntries(counted.map((key) => [key, categories])))}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    json: true,
  });
  return JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as Record<string, unknown>;
};

const chunked = (keys: string[]): string[][] =>
  Array.from({ length: Math.ceil(keys.length / CHAT_COPY_CHUNK_SIZE) }, (_, index) =>
    keys.slice(index * CHAT_COPY_CHUNK_SIZE, (index + 1) * CHAT_COPY_CHUNK_SIZE),
  );

const translatedChunk = (language: string, keys: string[]): Promise<Record<string, unknown>> =>
  translateLines(language, keys).catch((error: unknown) => {
    Logger.warn(`Translating ${keys.length} chat copy lines into ${language} failed:`, error);
    return {};
  });

// Only lines that keep their placeholders are kept; the rest are asked for again, and a copy missing too many
// isn't saved, so a later request translates it afresh instead of keeping English lines for good.
const translate = async (language: string): Promise<ChatCopy | null> => {
  const keys = Object.keys(CHAT_COPY);
  const counted = new Set<string>(pluralCategories(language).length ? CHAT_COPY_COUNTED : []);
  let lines: CopyLines = {};
  let plurals: NonNullable<ChatCopy['plurals']> = {};
  let missing = keys;
  for (let round = 0; round <= CHAT_COPY_RETRIES && missing.length; round += 1) {
    const parts = await Promise.all(chunked(missing).map((chunk) => translatedChunk(language, chunk)));
    const merged = Object.assign({}, ...parts) as Record<string, unknown>;
    lines = { ...lines, ...fittingLines(merged) };
    plurals = {
      ...plurals,
      ...fittingPlurals(Object.assign({}, ...parts.map((part) => part.plurals ?? {})), language),
    };
    missing = keys.filter((key) => !(key in lines) || (counted.has(key) && !(key in plurals)));
  }

  if (1 - missing.length / keys.length < CHAT_COPY_MIN_COVERAGE) {
    failedAt.set(language, Date.now());
    Logger.warn(`The chat copy in ${language} is missing ${missing.length} of ${keys.length} lines; not saved.`);
    return null;
  }
  const copy = withEnglish(lines, plurals);
  await ChatCopyModel.updateOne({ language }, { source: SOURCE, copy, updatedAt: new Date() }, { upsert: true });
  return copy;
};

const savedCopy = async (language: string): Promise<ChatCopy | null> => {
  const saved = await ChatCopyModel.findOne({ language, source: SOURCE }).lean();
  return saved ? fitting(saved.copy, language) : null;
};

// Null while the language can't be translated: right after a failed try, nothing is asked of Gemini again.
export const chatCopy = async (language: string): Promise<ChatCopy | null> => {
  if (language === CHAT_COPY_SOURCE_LANGUAGE) return CHAT_COPY;
  const saved = await savedCopy(language);
  if (saved) return saved;
  if (Date.now() - (failedAt.get(language) ?? 0) < CHAT_COPY_FAILURE_COOLDOWN_MS) return null;
  const pending = translating.get(language) ?? translate(language).finally(() => translating.delete(language));
  translating.set(language, pending);
  return pending;
};
