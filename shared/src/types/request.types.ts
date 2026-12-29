import type {
  ANSWER_SHARE_STATE,
  CHECK_DEPTH,
  CHECK_PAYER,
  CHECK_STAGE,
  CHECK_STATE,
  QUESTION_DECISION,
  REQUEST_STATUS,
} from '../constants/request-status.constants';
import type { ChatTurn } from './api.types';
import type { VerificationArtifact } from './artifact.types';
import type { CharacterLook } from './character.types';
import type { MethodCard } from './policy.types';
import type { SavedCheckChoice } from './proof.types';

export type RequestStatus = (typeof REQUEST_STATUS)[keyof typeof REQUEST_STATUS];

export type CheckState = (typeof CHECK_STATE)[keyof typeof CHECK_STATE];

export type CheckStage = (typeof CHECK_STAGE)[keyof typeof CHECK_STAGE];

export type CheckDepth = (typeof CHECK_DEPTH)[keyof typeof CHECK_DEPTH];

export type CheckPayer = (typeof CHECK_PAYER)[keyof typeof CHECK_PAYER];

export type CheckStatus =
  | { state: typeof CHECK_STATE.running; stage?: CheckStage | null }
  | { state: typeof CHECK_STATE.failed; error: string };

export type QuestionDecision = (typeof QUESTION_DECISION)[keyof typeof QUESTION_DECISION];

export type AnswerShareState = (typeof ANSWER_SHARE_STATE)[keyof typeof ANSWER_SHARE_STATE];

export interface AnswerShare {
  email: string;
  state: AnswerShareState;
  requestedAt: string;
}

export interface AnswerComment {
  text: string;
  addedAt: string;
  editedAt: string | null;
}

export interface AnswerCommentInput {
  text: string;
}

export interface RequestFileMeta {
  fileId: string;
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
}

export interface RequestQuestion {
  questionId: string;
  question: string;
  files?: RequestFileMeta[];
  method: MethodCard;
  decision: QuestionDecision;
  declineNote: string | null;
  comment: AnswerComment | null;
  artifact: VerificationArtifact | null;
  proofUrl: string | null;
  isPublic: boolean;
  shares?: AnswerShare[];
  check?: CheckStatus | null;
  excludedOwn?: string;
  savedChoice?: SavedCheckChoice;
  paidBy?: CheckPayer;
  addedAt: string | null;
  askedByEmail?: string;
  askedByName?: string;
}

export interface AnswerShareLink {
  link: string;
}

export interface AnswerVisibilityResult {
  isPublic: boolean;
  link: string | null;
}

export interface AnswerSharePost {
  line: string | null;
  image: string | null;
}

export interface IncomingRequest {
  requestId: string;
  requesterName: string;
  subjectName: string;
  subjectEmail: string;
  status: RequestStatus;
  questions: RequestQuestion[];
  createdAt: string;
  decidedAt?: string | null;
  cancelledAt?: string | null;
  requesterEmail?: string;
  teamId?: string | null;
  askerTeamName?: string | null;
  askerTeamPicture?: string | null;
  publicView?: boolean;
  subjectCharacter?: CharacterLook | null;
  isSubject?: boolean;
  isRequester?: boolean;
  language?: string;
  checkBlocked?: boolean;
  checkRunning?: boolean;
  checkUnblocked?: boolean;
  undelivered?: boolean;
}

// The side panel lists full requests, so an open chat reads its rounds from the lists instead of fetching each one.
export interface InboxRequest extends IncomingRequest {
  requesterEmail: string;
  activityAt: string;
  unseen: boolean;
  title: string | null; // the subject's own name for this chat
  firstFromAsker: boolean;
}

export interface SentRequest extends IncomingRequest {
  chat: ChatTurn[]; // asker only: the chat that led to this round
  activityAt: string;
  unseen: boolean;
  title: string | null; // the asker's own name for this chat
}

export interface ChatTitleInput {
  title: string;
}

export interface ChatTitleResponse {
  title: string | null;
}

export interface SentToOne {
  request: SentRequest;
  joined: boolean;
}

export interface NotSentTo {
  email: string;
  error: string;
}

export interface SentToMany {
  sent: SentToOne[];
  failed: NotSentTo[];
}

export interface AnalysisSummary {
  itemsAnalyzed: number;
  yearsCovered: number;
  eventsFound?: number;
}
