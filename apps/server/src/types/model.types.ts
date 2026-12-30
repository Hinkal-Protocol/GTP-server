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
  DeploymentMode,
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
  addedAt?: Date | null;
  askedByEmail?: string | null;
  askedByName?: string | null;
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
  requesterEmailHash: string;
  teamId: string | null;
  subjectEmail: string;
  subjectEmailHash: string;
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
  usageNoticeDue: boolean;
  checkBlockedAt: Date | null;
  checkUnblockedAt: Date | null;
  undeliveredAt: Date | null;
  deliveryDelayedAt: Date | null;
  inviteMessageIds: string[];
  deliveredMessageIds: string[];
  subjectHiddenAt: Date | null;
  askerTitle: string | null;
  subjectTitle: string | null;
  deployment?: DeploymentMode;
}

export interface AccountDocument {
  googleSub: string;
  linkedGoogleSub?: string;
  email: string;
  emailHash: string;
  displayName: string;
  avatarUrl: string | null;
  signedOutAt: Date | null;
  askerProfile: string;
  character: CharacterLook | null;
  picture: string | null;
  deployments: DeploymentMode[];
  createdAt: Date;
}

export interface UtmEventDocument {
  visitId: string;
  utmSource: string;
  event: UtmEvent;
  emailHash: string | null;
  questionCount: number;
  paidUsd: number;
  refId: string | null;
  deployment?: DeploymentMode;
  createdAt: Date;
}

export interface FeedbackDocument {
  byHash: string;
  email: string | null;
  kind: FeedbackKind;
  target: string;
  text: string;
  textHash: string;
  rating: FeedbackRating;
  note: string;
  chat: ChatTurn[];
  deployment?: DeploymentMode;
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
  subjectEmailHash?: string;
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
  emailHash: string;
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
  emailHash: string;
  googleSub: string | null;
  role: TeamRole;
  status: TeamMemberStatus;
  inviteTokenHash: string | null;
  invitedBy: string | null;
  invitedAt: Date | null;
  joinedAt: Date | null;
  removedAt: Date | null;
}
