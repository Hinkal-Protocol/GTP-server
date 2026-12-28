import {
  CHECK_DEPTH,
  CHECK_DEPTH_VALUES,
  CHECK_EXCLUSIONS_MAX_LENGTH,
  CHECK_EXCLUSIONS_NOTE_MAX_LENGTH,
  CHECK_PAYER,
  CHECK_PAYER_VALUES,
  CHECK_STAGE,
  CHECK_STATE,
  type CheckChoice,
  type CheckDepth,
  type CheckPayer,
  type CheckStage,
  type CheckStatus,
  QUESTION_DECISION,
  REQUEST_STATUS,
  type RequestStatus,
} from '@gtp/shared';
import { trusted } from 'mongoose';
import { CHECK_STALE_MS, REQUEST_ERRORS } from '@/constants';
import { RequestModel } from '@/models';
import type { CheckRecord, QuestionRecord, RequestDocument } from '@/types';
import { touched } from './activity';

const isStale = (check: CheckRecord): boolean => Date.now() - (check.aliveAt?.getTime() ?? 0) > CHECK_STALE_MS;

export const checkStatusOf = (question: QuestionRecord): CheckStatus | null => {
  const { check } = question;
  if (question.artifact || !check || question.decision === QUESTION_DECISION.cancelled) return null;
  if (check.state === CHECK_STATE.failed) {
    return { state: CHECK_STATE.failed, error: check.error ?? REQUEST_ERRORS.analysisFailed };
  }
  return isStale(check)
    ? { state: CHECK_STATE.failed, error: REQUEST_ERRORS.checkInterrupted }
    : { state: CHECK_STATE.running, stage: check.stage ?? null };
};

export const isAnalyzing = (question: QuestionRecord): boolean => {
  const status = checkStatusOf(question);
  return status?.state === CHECK_STATE.running && status.stage !== CHECK_STAGE.proving;
};

export const hasRunningCheck = ({ questions }: Pick<RequestDocument, 'questions'>): boolean =>
  questions.some(
    (question) =>
      question.decision === QUESTION_DECISION.accepted && checkStatusOf(question)?.state === CHECK_STATE.running,
  );

export const isCheckBlocked = (request: Pick<RequestDocument, 'checkBlockedAt' | 'questions'>): boolean =>
  Boolean(request.checkBlockedAt) && !hasRunningCheck(request);

export const liveStatusOf = ({ status, questions }: Pick<RequestDocument, 'status' | 'questions'>): RequestStatus =>
  status === REQUEST_STATUS.running && !questions.some(isAnalyzing) ? REQUEST_STATUS.accepted : status;

const setCheck = async (requestId: string, questionId: string, check: CheckRecord | null): Promise<void> => {
  await RequestModel.updateOne(
    { requestId, 'questions.questionId': questionId },
    { $set: { 'questions.$.check': check, ...touched() } },
  );
};

export const checkChoiceFrom = (body: unknown): CheckChoice => {
  const { depth, exclusions, exclusionsNote, exclusionsOwnNote, exclusionsNoteSignature, paidBy } = (body ??
    {}) as Partial<CheckChoice>;
  return {
    depth: CHECK_DEPTH_VALUES.includes(depth as CheckDepth) ? (depth as CheckDepth) : CHECK_DEPTH.standard,
    exclusions: typeof exclusions === 'string' ? exclusions.trim().slice(0, CHECK_EXCLUSIONS_MAX_LENGTH) : '',
    exclusionsNote:
      typeof exclusionsNote === 'string' ? exclusionsNote.trim().slice(0, CHECK_EXCLUSIONS_NOTE_MAX_LENGTH) : '',
    exclusionsOwnNote:
      typeof exclusionsOwnNote === 'string' ? exclusionsOwnNote.trim().slice(0, CHECK_EXCLUSIONS_NOTE_MAX_LENGTH) : '',
    exclusionsNoteSignature: typeof exclusionsNoteSignature === 'string' ? exclusionsNoteSignature : '',
    paidBy: CHECK_PAYER_VALUES.includes(paidBy as CheckPayer) ? (paidBy as CheckPayer) : CHECK_PAYER.asker,
  };
};

export const saveCheckChoice = async (
  requestId: string,
  questionIds: string[],
  { depth, exclusions }: CheckChoice,
): Promise<void> => {
  await Promise.all(
    questionIds.map((questionId) =>
      RequestModel.updateOne(
        {
          requestId,
          questions: trusted({ $elemMatch: { questionId, 'check.state': { $ne: CHECK_STATE.running } } }),
        },
        {
          $set: {
            'questions.$.depth': depth,
            'questions.$.exclusions': exclusions,
            'questions.$.exclusionsNote': '',
            'questions.$.exclusionsOwnNote': '',
          },
        },
      ),
    ),
  );
};

export const markCheckRunning = async (
  requestId: string,
  questionId: string,
  runId: string | null,
  stage: CheckStage | null = null,
  choice: CheckChoice | null = null,
): Promise<boolean> => {
  // Atomic: only one of two tabs starting at the same moment wins; a live run is only taken over by itself.
  const free = [
    { 'check.state': { $ne: CHECK_STATE.running } },
    { 'check.aliveAt': { $not: { $gte: new Date(Date.now() - CHECK_STALE_MS) } } },
    ...(runId ? [{ 'check.runId': runId }] : []),
  ];
  const { modifiedCount } = await RequestModel.updateOne(
    { requestId, questions: trusted({ $elemMatch: { questionId, decision: QUESTION_DECISION.accepted, $or: free } }) },
    {
      $set: {
        'questions.$.check': { state: CHECK_STATE.running, stage, aliveAt: new Date(), error: null, runId },
        ...(stage === CHECK_STAGE.proving && { checkBlockedAt: null, checkUnblockedAt: null }),
        ...(choice && {
          'questions.$.depth': choice.depth,
          'questions.$.paidBy': choice.paidBy,
          'questions.$.exclusions': choice.exclusions,
          'questions.$.exclusionsNote': choice.exclusionsNote,
          'questions.$.exclusionsOwnNote': choice.exclusionsOwnNote,
        }),
        ...touched(),
      },
    },
  );
  if (!modifiedCount) return false;
  // While the browser is still proving, the request still waits on the subject, so the asker can cancel.
  if (stage === CHECK_STAGE.proving) return true;
  await RequestModel.updateOne(
    { requestId, status: REQUEST_STATUS.accepted },
    { $set: { status: REQUEST_STATUS.running } },
  );
  return true;
};

// Keeps a running check live while its tab, or its analysis here, still works on it.
export const markCheckAlive = async (requestId: string, questionId: string, runId: string | null): Promise<void> => {
  await RequestModel.updateOne(
    {
      requestId,
      questions: trusted({ $elemMatch: { questionId, 'check.state': CHECK_STATE.running, 'check.runId': runId } }),
    },
    { $set: { 'questions.$.check.aliveAt': new Date() } },
  );
};

export const markCheckStage = async (requestId: string, questionId: string, stage: CheckStage): Promise<void> => {
  await RequestModel.updateOne(
    { requestId, questions: trusted({ $elemMatch: { questionId, 'check.state': CHECK_STATE.running } }) },
    { $set: { 'questions.$.check.stage': stage, ...touched() } },
  );
};

// With no check left running, the request waits on the subject again.
export const releaseIfIdle = async (requestId: string): Promise<void> => {
  await RequestModel.updateOne(
    {
      requestId,
      status: REQUEST_STATUS.running,
      questions: trusted({ $not: { $elemMatch: { 'check.state': CHECK_STATE.running } } }),
    },
    { $set: { status: REQUEST_STATUS.accepted } },
  );
};

export const noteCheckNeed = async (requestId: string, questionId: string, usd: number): Promise<void> => {
  await RequestModel.updateOne(
    { requestId, 'questions.questionId': questionId },
    { $set: { 'questions.$.neededUsd': usd } },
  );
};

export const markCheckFailed = async (requestId: string, questionId: string, error: string): Promise<void> => {
  await setCheck(requestId, questionId, { state: CHECK_STATE.failed, stage: null, aliveAt: null, error });
  await releaseIfIdle(requestId);
};

export const abortProving = async (
  requestId: string,
  questionId: string,
  runId: string,
  cancelled: boolean,
): Promise<boolean> => {
  const { modifiedCount } = await RequestModel.updateOne(
    {
      requestId,
      questions: trusted({
        $elemMatch: {
          questionId,
          'check.state': CHECK_STATE.running,
          'check.stage': CHECK_STAGE.proving,
          'check.runId': runId,
        },
      }),
    },
    {
      $set: {
        'questions.$.check': cancelled
          ? null
          : {
              state: CHECK_STATE.failed,
              stage: null,
              aliveAt: null,
              error: REQUEST_ERRORS.checkInterrupted,
              runId: null,
            },
        ...touched(),
      },
    },
  );
  return modifiedCount > 0;
};
