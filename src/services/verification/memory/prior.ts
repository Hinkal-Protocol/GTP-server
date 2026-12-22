import { trusted } from 'mongoose';
import { Gemini } from '@/API';
import {
  GEMINI_MODEL,
  PRIOR_QUESTION_LIMIT,
  PRIOR_REQUEST_SCAN,
  RELATED_MAX_TOKENS,
  RELATED_PROMPT,
} from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import type { QuestionRecord, RequestDoc, RequestDocument } from '@/types';
import { askerWording, chatFilter } from '../../requests/requests';

type FoundRequest = NonNullable<RequestDoc>;

// The latest answered questions of this chat (same asker and subject), newest first, never the question being answered.
const earlierQuestions = async (found: FoundRequest, questionId: string): Promise<QuestionRecord[]> => {
  const rows = await RequestModel.find(
    {
      ...chatFilter(found, found.subjectEmail),
      subjectHiddenAt: null,
      createdAt: trusted({ $lte: found.createdAt }),
    },
    { questions: 1 },
  )
    .sort({ createdAt: -1 })
    .limit(PRIOR_REQUEST_SCAN)
    .lean<Pick<RequestDocument, 'questions'>[]>();

  return rows
    .flatMap((row) => [...row.questions].reverse())
    .filter((question) => question.memo && question.artifact && question.questionId !== questionId)
    .slice(0, PRIOR_QUESTION_LIMIT);
};

const chooseRelated = async (question: string, earlier: QuestionRecord[]): Promise<string[]> => {
  const listed = earlier.map((record, index) => ({
    number: index + 1,
    question: askerWording(record),
  }));
  const text = await new Gemini().chat({
    model: GEMINI_MODEL,
    feature: 'memory_prior',
    max_tokens: RELATED_MAX_TOKENS,
    system: RELATED_PROMPT,
    content: `CURRENT: ${question}\n\nEARLIER:\n${JSON.stringify(listed, null, 1)}`,
    json: true,
  });
  const start = text.indexOf('{');
  const { related } = (start === -1 ? {} : JSON.parse(text.slice(start, text.lastIndexOf('}') + 1))) as {
    related?: unknown;
  };
  const picked = new Set(Array.isArray(related) ? related.map(Number) : []);
  return earlier.filter((_, index) => picked.has(index + 1)).map((record) => record.questionId);
};

// Related questions are chosen once per question and their ids kept, so search, picking and judging all see the same memos.
export const priorFor = async (found: FoundRequest, question: QuestionRecord): Promise<string> => {
  // Earlier memos were written without this question's EXCLUDED, so they can hold what it covers.
  if (question.exclusions) return '';
  try {
    const earlier = await earlierQuestions(found, question.questionId);
    let relatedIds = question.relatedQuestionIds;
    if (!relatedIds) {
      relatedIds = earlier.length ? await chooseRelated(askerWording(question), earlier) : [];
      await RequestModel.updateOne(
        { requestId: found.requestId, 'questions.questionId': question.questionId },
        { $set: { 'questions.$.relatedQuestionIds': relatedIds } },
      );
      question.relatedQuestionIds = relatedIds;
    }
    const related = new Set(relatedIds);
    return earlier
      .filter((record) => related.has(record.questionId))
      .map((record) => `Earlier question: ${askerWording(record)}\n${record.memo}`)
      .join('\n\n');
  } catch {
    Logger.warn('choosing earlier questions failed, answering without them');
    return '';
  }
};
