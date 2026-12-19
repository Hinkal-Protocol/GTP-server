import type {
  AnswerShareState,
  CheckDepth,
  CheckPayer,
  CheckStage,
  CheckState,
  QuestionDecision,
  RequestStatus,
} from '../types/request.types';

export const REQUEST_STATUS = {
  pendingInvite: 'pending_invite', // request created or invite resent
  accepted: 'accepted', // subject accepted the request and is marking its questions
  running: 'running', // a check on one of the accepted questions has started
  completed: 'completed', // every accepted question has its answer, or every question was declined
} as const;

export const REQUEST_STATUS_VALUES: readonly RequestStatus[] = Object.values(REQUEST_STATUS);

export const TERMINAL_STATUSES: readonly RequestStatus[] = [REQUEST_STATUS.completed];

export const CHECK_STATE = {
  running: 'running',
  failed: 'failed',
} as const;

export const CHECK_STATE_VALUES: readonly CheckState[] = Object.values(CHECK_STATE);

export const CHECK_STAGE = {
  proving: 'proving', // the subject's browser is reading their accounts; other tabs see the check running
  verifying: 'verifying',
  extracting: 'extracting',
  judging: 'judging',
};

export const CHECK_STAGE_VALUES: readonly CheckStage[] = Object.values(CHECK_STAGE);

export const CHECK_DEPTH = {
  standard: 'standard',
  inDepth: 'in_depth',
} as const;

export const CHECK_DEPTH_VALUES: readonly CheckDepth[] = Object.values(CHECK_DEPTH);

export const CHECK_PAYER = {
  asker: 'asker',
  answerer: 'answerer',
  team: 'team',
} as const;

export const CHECK_PAYER_VALUES: readonly CheckPayer[] = Object.values(CHECK_PAYER);

export const CHECK_HEARTBEAT_MS = 30_000;
export const CHECK_READING_MAX_MINUTES = 15;

export const QUESTION_DECISION = {
  pending: 'pending', // subject has not marked this question yet
  accepted: 'accepted', // subject agreed to have this question checked
  declined: 'declined', // subject refused this question
  cancelled: 'cancelled', // the asker withdrew this question before it was answered
} as const;

export const QUESTION_DECISION_VALUES: readonly QuestionDecision[] = Object.values(QUESTION_DECISION);

export const ANSWER_SHARE_STATE = {
  waiting: 'waiting',
  approved: 'approved',
  declined: 'declined',
} as const;

export const ANSWER_SHARE_STATE_VALUES: readonly AnswerShareState[] = Object.values(ANSWER_SHARE_STATE);

export const ANSWER_SHARES_MAX = 10;
