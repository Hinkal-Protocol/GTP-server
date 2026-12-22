import type { findRequest } from '@/services/requests/requests';
import type {
  AnswerShareState,
  AskChatState,
  BlogPostInput,
  CharacterLook,
  ChatCopy,
  ChatTurn,
  CheckDepth,
  CheckPayer,
  CheckStage,
  CheckState,
  EvidenceSourceId,
  FeedbackKind,
  FeedbackRating,
  Predicate,
  QuestionDecision,
  RequestFileMeta,
  RequestStatus,
  TeamMemberStatus,
  TeamRole,
  VerificationArtifact,
  WaitlistIntent,
} from '@gtp/shared';
import type { PersonCheckStatus, PublicProfile } from './evidence.types';
import type { UtmEvent } from './utm.types';

export interface AnswerShareRecord {
  email: string;
  emailHash: string;
  state: AnswerShareState;
  requestedAt: Date;
  decidedAt: Date | null;
}

export interface CheckRecord {
  state: CheckState;
  stage: CheckStage | null;
  aliveAt: Date | null;
  error: string | null;
  runId?: string | null; // private: never put in a client view
}

export interface QuestionDocumentRecord {
  files: RequestFileMeta[];
  claims: string[];
  shows?: string;
}

export interface AnswerCommentRecord {
  text: string;
  addedAt: Date;
  editedAt: Date | null;
}

export interface QuestionRecord {
  questionId: string;
  predicate: Predicate;
  decision: QuestionDecision;
  declineNote?: string | null;
  comment?: AnswerCommentRecord | null;
  artifact: VerificationArtifact | null;
  check: CheckRecord | null;
  neededUsd?: number | null;
  depth?: CheckDepth;
  paidBy?: CheckPayer;
  exclusions?: string;
  exclusionsNote?: string;
  exclusionsOwnNote?: string;
  isPublic: boolean;
  shares?: AnswerShareRecord[];
  memo?: string | null;
  connected?: EvidenceSourceId[];
  relatedQuestionIds?: string[];
  addedAt?: Date | null;
  document?: QuestionDocumentRecord | null;
  shareLines?: ShareLinesRecord | null;
  shareLinesTries?: number;
  shareImage?: string | null;
  shareCode?: string | null;
}

export interface ShareLinesRecord {
  own: string;
  named: string;
}

export interface RequestFileDocument extends RequestFileMeta {
  data: Buffer;
  owner?: string | null;
  createdAt: Date;
}

export type StoredRequestFile = Omit<RequestFileDocument, 'data'>;

export interface InviteTokenRecord {
  hash: string;
  issuedAt: Date;
}

export interface RequestDocument {
  requestId: string;
  requesterName: string;
  requesterEmail: string;
  teamId: string | null;
  subjectEmail: string;
  questions: QuestionRecord[];
  chat: ChatTurn[];
  purpose?: string;
  language: string;
  status: RequestStatus;
  inviteToken: string | null;
  inviteTokens: InviteTokenRecord[];
  subjectGoogleSub: string | null;
  createdAt: Date;
  updatedAt: Date;
  activityAt: Date;
  decidedAt: Date | null;
  cancelledAt: Date | null;
  answerUnseen: boolean;
  answerSeenBy: string[];
  questionUnseen: boolean;
  askerHiddenAt: Date | null;
  usageNoticeAt: Date | null;
  checkBlockedAt: Date | null;
  checkUnblockedAt: Date | null;
  undeliveredAt: Date | null;
  deliveryDelayedAt: Date | null;
  inviteMessageIds: string[];
  deliveredMessageIds: string[];
  subjectHiddenAt: Date | null;
  askerTitle: string | null;
  subjectTitle: string | null;
}

export interface AccountDocument {
  googleSub: string;
  linkedGoogleSub?: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  signedOutAt: Date | null;
  accessGrantedAt: Date | null;
  askerProfile: string;
  character: CharacterLook | null;
  picture: string | null;
  createdAt: Date;
}

export interface AccessInviteDocument {
  token: string;
  createdBy: string | null;
  holder: string | null;
  usedBy: string | null;
  usedByEmail: string | null;
  usedAt: Date | null;
  createdAt: Date;
}

export interface WaitlistDocument {
  email: string;
  createdAt: Date;
  invitedAt: Date | null;
  intent: WaitlistIntent | null;
  intentNote: string;
}

export interface UtmEventDocument {
  visitId: string;
  utmSource: string;
  event: UtmEvent;
  emailHash: string | null;
  questionCount: number;
  paidUsd: number;
  refId: string | null;
  createdAt: Date;
}

export interface FeedbackDocument {
  by: string;
  email: string | null;
  kind: FeedbackKind;
  target: string;
  text: string;
  textHash: string;
  rating: FeedbackRating;
  note: string;
  chat: ChatTurn[];
  createdAt: Date;
  updatedAt: Date;
}

export interface DraftDocument {
  owner: string;
  draftId: string;
  title: string;
  chat: AskChatState;
  requesterEmail: string;
  subjectEmail?: string;
  teamId: string | null;
  revision: number;
  updatedAt: Date;
  createdAt: Date;
}

export interface SavedQuestionDocument {
  owner: string;
  text: string;
  textHash: string;
  createdAt: Date;
}

export interface BlockedEmailDocument {
  owner: string;
  email: string;
  emailHash: string;
  createdAt: Date;
}

export interface BillingTesterDocument {
  email: string;
  createdAt: Date;
}

export type RequestDoc = Awaited<ReturnType<typeof findRequest>>;

export interface PeopleCheckDocument {
  key: string;
  status: PersonCheckStatus;
  profile: PublicProfile | null;
  checkedAt: Date;
  expiresAt: Date;
}

export interface EmailCodeDocument {
  email: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  lastSentAt: Date;
  sends: number;
  windowStartedAt: Date;
  purgeAt: Date;
}

export interface ChatCopyDocument {
  language: string;
  source: string;
  copy: ChatCopy;
  updatedAt: Date;
}

export interface BlogPostDocument extends Omit<BlogPostInput, 'publishedAt'> {
  publishedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface BlogPreviewDocument {
  tokenHash: string;
  postId: string;
  expiresAt: Date;
}

export interface TeamDocument {
  teamId: string;
  name: string;
  picture: string | null;
  ownerSub: string;
  ownerEmail: string;
  activatedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
}

export interface TeamMemberDocument {
  teamId: string;
  email: string;
  googleSub: string | null;
  role: TeamRole;
  status: TeamMemberStatus;
  inviteTokenHash: string | null;
  invitedBy: string | null;
  invitedAt: Date | null;
  joinedAt: Date | null;
  removedAt: Date | null;
}
