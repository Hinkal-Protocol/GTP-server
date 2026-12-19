import type { Predicate } from '@gtp/shared';
import { Gemini } from '@/API';
import { Logger } from '@/functions/utils';
import { GEMINI_MODEL, PREDICATE_PROMPT } from '@/constants';
import { PredicateUnavailableError } from '@/errors';
import type { CompiledQuestion } from '@/types';

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const openPredicate = (question: string, restated: string, compiled: CompiledQuestion = {}): Predicate => ({
  subject: question.trim(),
  question: restated.trim() || question.trim(),
  ...(text(compiled.answerWith) && { answerWith: text(compiled.answerWith) }),
});

// If it cannot be asked, the question is refused: the invite email would show it to the subject long before
// the judge's privacy rules apply.
export const compilePredicate = async (
  question: string,
): Promise<{ predicate: Predicate; readable: boolean; secret: boolean }> => {
  const trimmed = question.trim();

  try {
    const reply = await new Gemini().chat({
      model: GEMINI_MODEL,
      feature: 'predicate',
      max_tokens: 500,
      system: PREDICATE_PROMPT,
      content: trimmed,
      json: true,
    });
    if (!reply) throw new Error('The model returned an empty reply.');

    const json = reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1);
    const parsed = JSON.parse(json) as CompiledQuestion;
    return {
      predicate: openPredicate(trimmed, text(parsed.question), parsed),
      readable: parsed.readable !== false,
      secret: parsed.secret === true,
    };
  } catch (error) {
    Logger.error('Screening the ask with the model failed; refusing it:', error);
    throw new PredicateUnavailableError();
  }
};
