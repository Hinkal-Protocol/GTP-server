import type { DraftOverlap, DraftOverlaps } from '@gtp/shared';
import { Gemini } from '@/API';
import { Logger } from '@/functions/utils';
import { GEMINI_MODEL, OVERLAP_MAX_TOKENS, OVERLAP_PROMPT } from '@/constants';

const numberIn = (value: unknown, count: number): number | null =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= count ? (value as number) : null;

const consistent = (pairs: DraftOverlap[], { drop, keep }: DraftOverlap): DraftOverlap[] =>
  pairs.some((pair) => pair.drop === drop || pair.drop === keep || pair.keep === drop)
    ? pairs
    : [...pairs, { drop, keep }];

export const draftOverlaps = async (questions: string[]): Promise<DraftOverlaps> => {
  try {
    const reply = await new Gemini().chat({
      model: GEMINI_MODEL,
      feature: 'draft_overlaps',
      max_tokens: OVERLAP_MAX_TOKENS,
      system: OVERLAP_PROMPT,
      content: `QUESTIONS:\n${questions.map((question, index) => `${index + 1}. ${question}`).join('\n')}`,
      json: true,
    });
    const { overlaps } = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as {
      overlaps?: unknown;
    };
    const pairs = (Array.isArray(overlaps) ? overlaps : []).flatMap((item: unknown) => {
      const { drop, keep } = (item ?? {}) as { drop?: unknown; keep?: unknown };
      const dropped = numberIn(drop, questions.length);
      const kept = numberIn(keep, questions.length);
      return dropped && kept && dropped !== kept ? [{ drop: dropped, keep: kept }] : [];
    });
    return { overlaps: pairs.reduce(consistent, []) };
  } catch (error) {
    Logger.error('Finding overlapping questions failed:', error);
    return { overlaps: [] };
  }
};
