import { trusted } from 'mongoose';
import { PRIOR_FIRST_QUESTIONS, PRIOR_QUESTION_LIMIT } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import type { QuestionRecord, RequestDoc, RequestDocument } from '@/types';
import { shownAnswer } from '../../questions/follow-ups';
import { chatFilter } from '../../requests/requests';

type FoundRequest = NonNullable<RequestDoc>;

// Newest first. Past the limit, only the chat's first and newest questions stay, but its first and last requests stay whole, even over the limit.
const withinLimit = (requests: QuestionRecord[][]): QuestionRecord[] => {
  const questions = requests.flat();
  const newest = Math.max(PRIOR_QUESTION_LIMIT - PRIOR_FIRST_QUESTIONS, requests.at(0)?.length ?? 0);
  const oldest = Math.max(PRIOR_FIRST_QUESTIONS, requests.at(-1)?.length ?? 0);
  return questions.filter((_, index) => index < newest || index >= questions.length - oldest);
};

// Answered questions of this chat (same asker and subject). The question being answered has no artifact yet.
const earlierQuestions = async (found: FoundRequest): Promise<QuestionRecord[]> => {
  const rows = await RequestModel.find(
    {
      ...chatFilter(found, found.subjectEmail),
      askerHiddenAt: null,
      subjectHiddenAt: null,
      createdAt: trusted({ $lte: found.createdAt }),
    },
    { questions: 1 },
  )
    .sort({ createdAt: -1 })
    .lean<Pick<RequestDocument, 'questions'>[]>();

  return withinLimit(
    rows
      .map((row) => row.questions.filter((question) => question.artifact).reverse())
      .filter((questions) => questions.length),
  );
};

export const priorFor = async (found: FoundRequest): Promise<string> => {
  try {
    const earlier = await earlierQuestions(found);
    return earlier
      .map((question) =>
        [shownAnswer(question), question.memo && `Private notes: ${question.memo}`].filter(Boolean).join('\n'),
      )
      .join('\n\n');
  } catch {
    Logger.warn('reading earlier questions failed, answering without them');
    return '';
  }
};
