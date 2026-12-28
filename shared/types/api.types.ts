import type { CHAT_ACTION, MESSAGE_INTENT, SHARPEN_KIND } from '../constants/question.constants';
import type { VerificationArtifact } from './artifact.types';
import type { MethodCard } from './policy.types';
import type { AnalysisSummary, InboxRequest, QuestionDecision, RequestStatus, SentRequest } from './request.types';
import type { User } from './user.types';

export interface SessionResponse {
  user: User | null;
  expiredSessions?: boolean;
}

export interface SignedInAccount {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  expired: boolean;
  waiting: number;
  newAnswers: number;
}

export interface SignedInAccountsResponse {
  accounts: SignedInAccount[];
}

export interface SignOutInput {
  accountId?: string;
}

export interface CreateRequestQuestionInput {
  question: string;
  files?: ChatFileInput[];
  fileIds?: string[];
}

export interface AddQuestionsInput {
  questions: CreateRequestQuestionInput[];
}

export interface UploadDraftFileInput {
  file: ChatFileInput;
}

export interface UploadedDraftFile {
  fileId: string;
}

export type SharpenKind = (typeof SHARPEN_KIND)[keyof typeof SHARPEN_KIND];

export interface QuestionPart {
  text: string;
  added: boolean;
}

export interface SharpenQuestionInput {
  question: string;
}

export interface FollowUpQuestionsInput {
  questions: string[];
  subjectEmail?: string;
  language?: string;
}

export interface FollowUpQuestions {
  ideas: string[];
}

export interface DraftOverlapsInput {
  questions: string[];
}

export interface DraftOverlap {
  drop: number;
  keep: number;
}

export interface DraftOverlaps {
  overlaps: DraftOverlap[];
}

export interface ChatTurn {
  from: 'asker' | 'gtp';
  text: string;
}

export interface ChatFileInput {
  name: string;
  mimeType: string;
  data: string;
}

export interface UnderstandMessageInput {
  message: string;
  history?: ChatTurn[]; // Everything shown in this chat so far, earlier rounds included, oldest first.
  files?: ChatFileInput[];
  sharedFiles?: ChatFileInput[];
  sharedFileIds?: string[];
  drafted?: number;
}

// recipient: the email the message names as who to send the questions to, whatever else it says; others: the rest
// of the people it names, who get the same questions in their own requests.
export interface UnderstoodQuestion {
  question: string;
  sharpened: SharpenedQuestion;
  files?: string[];
}

export type UnderstoodMessage = (
  | ({ intent: typeof MESSAGE_INTENT.question } & UnderstoodQuestion)
  | {
      intent: typeof MESSAGE_INTENT.situation;
      lead: string;
      ideas: string[];
      more?: number;
      ideaFiles?: Record<string, string[]>;
    }
  | { intent: typeof MESSAGE_INTENT.help; answer: string; asksEmail?: boolean }
  | {
      intent: typeof MESSAGE_INTENT.action;
      action: ChatAction;
      more?: ChatAction[];
      answer: string;
      also?: UnderstoodQuestion;
    }
  | { intent: typeof MESSAGE_INTENT.offTopic; answer?: string }
) & { recipient?: string; others?: string[]; language?: string; unreachable?: string; blocked?: string[] };

// Questions are named by their exact text as HISTORY shows it, never by number.
export type ChatAction =
  | {
      kind: typeof CHAT_ACTION.add | typeof CHAT_ACTION.remove | typeof CHAT_ACTION.resend | typeof CHAT_ACTION.cancel;
      questions: string[];
    }
  | { kind: typeof CHAT_ACTION.edit; question: string; text: string; edits?: QuestionEdit[] }
  | { kind: typeof CHAT_ACTION.finish | typeof CHAT_ACTION.show }
  | { kind: typeof CHAT_ACTION.subject; email: string; name?: string };

export interface QuestionEdit {
  question: string;
  text: string;
}

export interface SharpenedQuestion {
  kind: SharpenKind;
  parts: QuestionPart[];
  reason: string;
  split?: string[]; // Set when the text holds several unrelated questions; each one, to ask separately.
  splitFiles?: boolean[];
}

export interface CreateRequestInput {
  questions: CreateRequestQuestionInput[];
  subjectEmail: string;
  requesterEmail: string;
  chat?: ChatTurn[]; // What was said in the chat before this round was sent, for later rounds to build on.
  language?: string;
}

export interface CreateRequestsInput {
  questions: CreateRequestQuestionInput[];
  subjectEmails: string[];
  chat?: ChatTurn[];
  language?: string;
}

export interface EmailCodeInput {
  email: string;
}

export interface EmailCodeSent {
  email: string;
  resendInSeconds: number;
}

export interface EmailCodeConfirmInput {
  email: string;
  code: string;
}

export interface VerifiedEmailResponse {
  email: string | null;
}

export interface EmailCodeConfirmed {
  email: string;
  token: string;
}

export interface QuestionDecisionInput {
  questionId: string;
  accept: boolean;
  note?: string;
}

export interface DecisionsInput {
  decisions: QuestionDecisionInput[];
}

export interface RequestsPageInput {
  limit: number;
  cursor: string | null;
  search?: string;
}

export interface SentRequestsResponse {
  requests: SentRequest[];
  nextCursor: string | null;
}

export interface InboxResponse {
  requests: InboxRequest[];
  nextCursor: string | null;
}

// Question counts for each side panel filter, across every request rather than only the loaded pages.
// Contacts listed before this request's contact in its side panel section.
export interface ContactPosition {
  index: number;
}

export interface SentPosition extends ContactPosition {
  teamId: string | null;
}

export interface WaitingChatResponse {
  requestId: string | null;
  subjectName: string;
}

export interface DeliverabilityResponse {
  undeliverable: string | null;
  blocked?: boolean;
}

// The latest activity on each side, so the client refetches its request lists only when something changed.
export interface RequestsAttention {
  waiting: number;
  newAnswers: number;
}

export interface RequestsActivity {
  sent: string | null;
  received: string | null;
  usage: number;
}

export interface DecisionsResponse {
  status: RequestStatus;
}

export interface RequestProgress {
  requestId: string;
  subjectName: string;
  requesterEmail: string;
  status: RequestStatus;
  questions: { questionId: string; question: string; decision: QuestionDecision; addedAt: string | null }[];
  createdAt: string;
  decidedAt: string | null;
  cancelledAt: string | null;
  checkBlocked: boolean;
  checkRunning: boolean;
  checkUnblocked: boolean;
  undelivered: boolean;
  deliveryDelayed: boolean;
}

export interface AnalyzeResponse {
  artifact: VerificationArtifact;
  status: RequestStatus;
  proofUrl: string;
  method: MethodCard;
  summary?: AnalysisSummary;
}
