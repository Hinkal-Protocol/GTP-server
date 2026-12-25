import { createHash, randomBytes } from 'node:crypto';
import { QUESTION_DECISION, REQUEST_STATUS, TERMINAL_STATUSES } from '@gtp/shared';
import { trusted } from 'mongoose';
import { CHECK_RESERVE_USD, INVITE_TOKEN_BYTES, INVITE_TOKENS_MAX, REQUEST_INVITE_MAX_AGE_MS } from '@/constants';
import { RequestModel } from '@/models';
import type { CheckNeed, QuestionRecord, RequestDocument } from '@/types';

type WithQuestions = Pick<RequestDocument, 'questions'>;
type WithStatus = Pick<RequestDocument, 'status'>;

export const newInviteToken = (): string => randomBytes(INVITE_TOKEN_BYTES).toString('base64url');

// Only the hash is stored, so a database leak gives no working invite links
export const hashInviteToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export const issueInviteToken = async (requestId: string): Promise<string> => {
  const token = newInviteToken();
  await RequestModel.updateOne(
    { requestId },
    {
      $push: {
        inviteTokens: { $each: [{ hash: hashInviteToken(token), issuedAt: new Date() }], $slice: -INVITE_TOKENS_MAX },
      },
    },
  );
  return token;
};

export const inviteTokenFilter = (token: string) => {
  const hash = hashInviteToken(token);
  const since = new Date(Date.now() - REQUEST_INVITE_MAX_AGE_MS);
  return {
    $or: [
      { inviteTokens: trusted({ $elemMatch: { hash, issuedAt: { $gt: since } } }) },
      { inviteToken: hash, createdAt: trusted({ $gt: since }) },
    ],
  };
};

export const acceptedQuestions = (request: WithQuestions): QuestionRecord[] =>
  request.questions.filter((question) => question.decision === QUESTION_DECISION.accepted);

type NeedQuestion = Pick<QuestionRecord, 'questionId' | 'decision' | 'neededUsd'> & { artifact: unknown };

interface NeedRequest {
  requestId: string;
  questions: NeedQuestion[];
}

export const checkNeedOf = ({
  questionId,
  neededUsd,
}: Pick<QuestionRecord, 'questionId' | 'neededUsd'>): CheckNeed => ({
  questionId,
  usd: Math.max(CHECK_RESERVE_USD, neededUsd ?? 0),
});

export const checkNeedsOf = ({ questions }: { questions: NeedQuestion[] }): CheckNeed[] =>
  questions
    .filter((question) => question.decision === QUESTION_DECISION.accepted && !question.artifact)
    .map(checkNeedOf);

// Answers are large, so each comes back only as true when the question has one
export const checkNeedRequests = (filter: Record<string, unknown>): Promise<NeedRequest[]> =>
  RequestModel.aggregate<NeedRequest>([
    { $match: filter },
    {
      $project: {
        _id: 0,
        requestId: 1,
        questions: {
          $map: {
            input: { $ifNull: ['$questions', []] },
            as: 'question',
            in: {
              questionId: '$$question.questionId',
              decision: '$$question.decision',
              neededUsd: '$$question.neededUsd',
              artifact: { $cond: [{ $eq: [{ $ifNull: ['$$question.artifact', null] }, null] }, null, true] },
            },
          },
        },
      },
    },
  ]);

const isOpen = (question: Pick<NeedQuestion, 'decision' | 'artifact'>): boolean =>
  question.decision === QUESTION_DECISION.pending ||
  (question.decision === QUESTION_DECISION.accepted && !question.artifact);

export const openCheckNeedsOf = ({ questions }: NeedRequest): CheckNeed[] => questions.filter(isOpen).map(checkNeedOf);

export const plannedCheckNeedsOf = ({ questions }: WithQuestions, questionIds: string[]): CheckNeed[] =>
  questions
    .filter(
      ({ questionId, decision, artifact }) =>
        questionIds.includes(questionId) && decision !== QUESTION_DECISION.cancelled && !artifact,
    )
    .map(checkNeedOf);

export const hasOpenQuestions = (request: WithQuestions): boolean => request.questions.some(isOpen);

export const isDecided = (request: WithQuestions): boolean =>
  request.questions.every((question) => question.decision !== QUESTION_DECISION.pending);

export const isSettled = (request: WithQuestions): boolean => {
  const accepted = acceptedQuestions(request);
  return accepted.length > 0 && accepted.every((question) => question.artifact);
};

export const isTerminal = (request: WithStatus): boolean => TERMINAL_STATUSES.includes(request.status);

export const isAccepted = (request: WithStatus): boolean => request.status !== REQUEST_STATUS.pendingInvite;

export const isCommitted = (request: WithStatus & WithQuestions): boolean =>
  !isTerminal(request) && isAccepted(request) && isDecided(request) && acceptedQuestions(request).length > 0;
