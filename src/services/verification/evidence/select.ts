import { CHECK_DEPTH, mapWithConcurrency } from '@gtp/shared';
import { Gemini } from '@/API';
import {
  GEMINI_MODEL,
  IN_DEPTH_SELECTION_RULE,
  SELECTION_CHUNK_SIZE,
  SELECTION_CONCURRENCY,
  SELECTION_MAX_QUERIES,
  SELECTION_MEETING_PROMPT,
  SELECTION_PICK_MAX_TOKENS,
  SELECTION_PICK_PROMPT,
  SELECTION_QUERY_MAX_TOKENS,
  SELECTION_QUERY_PROMPT,
  SELECTION_QUERY_SCHEMA,
  SELECTION_SLACK_QUERY_PROMPT,
} from '@/constants';
import { Logger } from '@/functions/utils';
import type { CheckDepth, GmailHeader, GranolaMeeting } from '@gtp/shared';
import { scopedQuestionId } from '@/services/usage/gemini-usage';
import { excludedLine } from '../policy/privacy';
import type { AskerIdentity, GeminiDetails } from '@/types';

const askerLine = (asker: AskerIdentity | null): string => (asker ? `${asker.name} <${asker.email}>` : 'unknown');

const excludedPart = (exclusions: string): string => (exclusions ? `\n\n${excludedLine(exclusions)}` : '');

const selectionPrompt = (prompt: string, depth?: CheckDepth): string =>
  depth === CHECK_DEPTH.inDepth ? `${prompt}\n\n${IN_DEPTH_SELECTION_RULE}` : prompt;

// Empty or brace-less model output means "nothing to return", not a failure
const jsonFrom = <T>(text: string): T => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  return (start === -1 || end < start ? {} : JSON.parse(text.slice(start, end + 1))) as T;
};

const ask = (
  gemini: Gemini,
  system: string,
  content: string,
  maxTokens: number,
  schema?: Record<string, unknown>,
  details?: GeminiDetails,
): Promise<string> =>
  gemini.chat({
    model: GEMINI_MODEL,
    feature: 'select',
    max_tokens: maxTokens,
    system,
    content,
    json: true,
    schema,
    details,
  });

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

const queriesFrom = async (prompt: string, content: string): Promise<string[]> => {
  const output = await ask(new Gemini(), prompt, content, SELECTION_QUERY_MAX_TOKENS, SELECTION_QUERY_SCHEMA);

  let queries: unknown;
  try {
    ({ queries } = jsonFrom<{ queries?: unknown }>(output));
  } catch {
    // A schema still can't stop output cut off at the token budget
    Logger.warn('search query output was not valid JSON, searching without model queries');
    return [];
  }

  return Array.isArray(queries)
    ? queries
        .map(String)
        .filter((query) => query.trim())
        .slice(0, SELECTION_MAX_QUERIES)
    : [];
};

export const searchQueriesFor = async (
  question: string,
  findings: GmailHeader[] = [],
  asker: AskerIdentity | null = null,
  prior = '',
  exclusions = '',
  depth?: CheckDepth,
): Promise<string[]> => {
  const known = findings.map(({ from, to, subject }) => ({ from, to, subject }));
  const content = `QUESTION: ${question}\nASKER: ${askerLine(asker)}${known.length ? `\n\nFINDINGS:\n${JSON.stringify(known, null, 1)}` : ''}${prior ? `\n\nPRIOR:\n${prior}` : ''}${excludedPart(exclusions)}`;
  return queriesFrom(selectionPrompt(SELECTION_QUERY_PROMPT, depth), content);
};

export const slackQueriesFor = (
  question: string,
  prior = '',
  exclusions = '',
  depth?: CheckDepth,
  askerFiles: string[] = [],
): Promise<string[]> =>
  queriesFrom(
    selectionPrompt(SELECTION_SLACK_QUERY_PROMPT, depth),
    `QUESTION: ${question}${askerFiles.length ? `\nASKER_FILES: ${askerFiles.join('; ')}` : ''}${prior ? `\n\nPRIOR:\n${prior}` : ''}${excludedPart(exclusions)}`,
  );

const pickIds = async <T extends { id: string }>(
  prompt: string,
  label: string,
  detail: 'emails' | 'meetings',
  question: string,
  items: T[],
  asker: AskerIdentity | null,
  prior: string,
  exclusions: string,
): Promise<string[]> => {
  if (!items.length) return [];
  const gemini = new Gemini();

  const known = new Set(items.map((item) => item.id));
  const results = await mapWithConcurrency(
    chunks(items, SELECTION_CHUNK_SIZE),
    SELECTION_CONCURRENCY,
    async (chunk) => {
      const content = `QUESTION: ${question}\nASKER: ${askerLine(asker)}${prior ? `\n\nPRIOR:\n${prior}` : ''}${excludedPart(exclusions)}\n\n${label}:\n${JSON.stringify(chunk, null, 1)}`;
      // How many emails or meetings this call looked through
      const details = { [detail]: chunk.length };
      const { ids } = jsonFrom<{ ids?: unknown }>(
        await ask(gemini, prompt, content, SELECTION_PICK_MAX_TOKENS, undefined, details),
      );
      const picked = Array.isArray(ids) ? ids.map(String).filter((id) => known.has(id)) : [];
      if (detail === 'meetings')
        Logger.log(
          `[granola-debug] pick chunk question=${scopedQuestionId()} listed=${chunk.length} returned=${Array.isArray(ids) ? ids.length : 'none'} known=${picked.length}`,
        );
      return picked;
    },
  );

  return results.flatMap((result, index) => {
    if (result.status === 'fulfilled') return result.value;
    Logger.warn(`picking ${label.toLowerCase()} failed for chunk ${index + 1}/${results.length}`);
    return [];
  });
};

export const pickRelevant = (
  question: string,
  headers: GmailHeader[],
  asker: AskerIdentity | null = null,
  prior = '',
  exclusions = '',
  depth?: CheckDepth,
): Promise<string[]> =>
  pickIds(
    selectionPrompt(SELECTION_PICK_PROMPT, depth),
    'EMAILS',
    'emails',
    question,
    headers,
    asker,
    prior,
    exclusions,
  );

export const pickMeetings = (
  question: string,
  meetings: GranolaMeeting[],
  asker: AskerIdentity | null = null,
  prior = '',
  exclusions = '',
  depth?: CheckDepth,
): Promise<string[]> =>
  pickIds(
    selectionPrompt(SELECTION_MEETING_PROMPT, depth),
    'MEETINGS',
    'meetings',
    question,
    meetings,
    asker,
    prior,
    exclusions,
  );
