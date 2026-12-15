import { createHash, randomBytes } from 'node:crypto';
import { QUESTION_DECISION, REQUEST_STATUS, TERMINAL_STATUSES } from '@gtp/shared';
import { trusted } from 'mongoose';
import { INVITE_TOKEN_BYTES, INVITE_TOKENS_MAX, REQUEST_INVITE_MAX_AGE_MS } from '@/constants';
import { RequestModel } from '@/models';
import type { QuestionRecord, RequestDocument } from '@/types';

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

const isOpen = (question: QuestionRecord): boolean =>
  question.decision === QUESTION_DECISION.pending ||
  (question.decision === QUESTION_DECISION.accepted && !question.artifact);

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
