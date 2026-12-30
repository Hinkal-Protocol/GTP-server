import mongoose, { Schema } from 'mongoose';
import mongooseLeanGetters from 'mongoose-lean-getters';
import {
  ANSWER_SHARE_STATE,
  ANSWER_SHARE_STATE_VALUES,
  type ArtifactAccount,
  type ArtifactDisclosure,
  type ArtifactReason,
  type ChatTurn,
  CHECK_DEPTH,
  CHECK_DEPTH_VALUES,
  CHECK_PAYER,
  CHECK_PAYER_VALUES,
  CHECK_STAGE_VALUES,
  CHECK_STATE_VALUES,
  DEPLOYMENT_MODE,
  type Predicate,
  QUESTION_DECISION,
  QUESTION_DECISION_VALUES,
  REQUEST_STATUS,
  REQUEST_STATUS_VALUES,
  type VerificationArtifact,
} from '@gtp/shared';
import type {
  AnswerCommentRecord,
  AnswerShareRecord,
  CheckRecord,
  InviteTokenRecord,
  QuestionDocumentRecord,
  QuestionRecord,
  RequestDocument,
  ShareLinesRecord,
} from '@/types';
import { encryptedString } from '@/functions/crypto/encryption';

const EVIDENCE_SOURCES = ['gmail', 'github', 'slack', 'granola'];

const predicateSchema = new Schema<Predicate>(
  {
    subject: { ...encryptedString, required: true },
    question: { ...encryptedString, required: true },
    answerWith: { ...encryptedString },
  },
  { _id: false },
);

const reasonSchema = new Schema<ArtifactReason>(
  {
    finding: { ...encryptedString, required: true },
    source: { type: String, enum: EVIDENCE_SOURCES, required: true },
    label: { ...encryptedString },
  },
  { _id: false },
);

const accountSchema = new Schema<ArtifactAccount>(
  {
    source: { type: String, enum: EVIDENCE_SOURCES, required: true },
    name: { ...encryptedString, required: true },
  },
  { _id: false },
);

const disclosureSchema = new Schema<ArtifactDisclosure>(
  {
    sources_used: [{ type: String, enum: EVIDENCE_SOURCES }], // which connected accounts (gmail, slack, github, granola) the evidence came from
    sources_unread: { type: [{ type: String, enum: EVIDENCE_SOURCES }], default: undefined }, // connected sources the browser could not read, so the answer does not use them
    granola_history_days: { type: Number, default: undefined },
    depth: { type: String, enum: CHECK_DEPTH_VALUES, default: undefined },
    excluded: { ...encryptedString, default: undefined },
    hidden: { type: Boolean, default: undefined },
    accounts: { type: [accountSchema], default: undefined }, // the proven mailbox, Slack workspace, GitHub login and Granola account behind sources_used
    summary: { ...encryptedString, required: true }, // short public answer, written by the judge under the privacy rules
    reasons: { type: [reasonSchema], default: undefined }, // the findings that decided the answer, each with its source, under the privacy rules
  },
  { _id: false },
);

const artifactSchema = new Schema<VerificationArtifact>(
  {
    disclosure: { type: disclosureSchema, required: true },
    timestamp: { type: String, required: true },
  },
  { _id: false },
);

const checkSchema = new Schema<CheckRecord>(
  {
    state: { type: String, enum: CHECK_STATE_VALUES, required: true },
    stage: { type: String, enum: CHECK_STAGE_VALUES, default: null },
    aliveAt: { type: Date, default: null }, // last sign of life: set when the check starts, refreshed by its heartbeat
    error: { type: String, default: null },
    runId: { type: String, default: null },
  },
  { _id: false },
);

const shareSchema = new Schema<AnswerShareRecord>(
  {
    email: { ...encryptedString, required: true, lowercase: true, trim: true },
    emailHash: { type: String, required: true },
    state: { type: String, enum: ANSWER_SHARE_STATE_VALUES, default: ANSWER_SHARE_STATE.waiting },
    requestedAt: { type: Date, required: true },
    decidedAt: { type: Date, default: null },
  },
  { _id: false },
);

const fileMetaSchema = new Schema<QuestionDocumentRecord['files'][number]>(
  {
    fileId: { type: String, required: true },
    name: { ...encryptedString, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
  },
  { _id: false },
);

const commentSchema = new Schema<AnswerCommentRecord>(
  {
    text: { ...encryptedString, required: true },
    addedAt: { type: Date, required: true },
    editedAt: { type: Date, default: null },
  },
  { _id: false },
);

const documentSchema = new Schema<QuestionDocumentRecord>(
  {
    files: { type: [fileMetaSchema], required: true },
    claims: { type: [encryptedString], default: [] },
    shows: { ...encryptedString, default: '' },
  },
  { _id: false },
);

const shareLinesSchema = new Schema<ShareLinesRecord>(
  {
    own: { ...encryptedString, required: true },
    named: { ...encryptedString, required: true },
  },
  { _id: false },
);

const questionSchema = new Schema<QuestionRecord>(
  {
    questionId: { type: String, required: true },
    predicate: { type: predicateSchema, required: true },
    decision: { type: String, enum: QUESTION_DECISION_VALUES, default: QUESTION_DECISION.pending },
    declineNote: { ...encryptedString, default: null },
    comment: { type: commentSchema, default: null },
    artifact: { type: artifactSchema, default: null },
    check: { type: checkSchema, default: null },
    neededUsd: { type: Number, default: null },
    depth: { type: String, enum: CHECK_DEPTH_VALUES, default: CHECK_DEPTH.standard },
    paidBy: { type: String, enum: CHECK_PAYER_VALUES, default: CHECK_PAYER.asker },
    exclusions: { ...encryptedString, default: '' },
    exclusionsNote: { ...encryptedString, default: '' },
    exclusionsOwnNote: { ...encryptedString, default: '' },
    isPublic: { type: Boolean, default: false },
    shares: { type: [shareSchema], default: undefined },
    memo: { ...encryptedString, default: null }, // private: never put in a client view
    connected: { type: [String], default: undefined }, // private: sources the answerer's proofs came from, for admin usage
    addedAt: { type: Date, default: null },
    askedByEmail: { ...encryptedString, default: null, lowercase: true },
    askedByName: { ...encryptedString, default: null },
    document: { type: documentSchema, default: null },
    shareLines: { type: shareLinesSchema, default: null },
    shareLinesTries: { type: Number, default: 0 },
    shareImage: { type: String, default: null },
    shareCode: { type: String, default: null },
  },
  { _id: false },
);

export const chatTurnSchema = new Schema<ChatTurn>(
  {
    from: { type: String, enum: ['asker', 'gtp'], required: true },
    text: { ...encryptedString, required: true },
  },
  { _id: false },
);

const inviteTokenSchema = new Schema<InviteTokenRecord>(
  {
    hash: { type: String, required: true },
    issuedAt: { type: Date, required: true },
  },
  { _id: false },
);

const requestSchema = new Schema<RequestDocument>(
  {
    requestId: { type: String, required: true, unique: true },
    requesterName: { ...encryptedString, default: 'A requester' }, // the email when the asker has no name
    requesterEmail: { ...encryptedString, default: '', lowercase: true },
    requesterEmailHash: { type: String, default: '', index: true },
    teamId: { type: String, default: null },
    subjectEmail: { ...encryptedString, required: true, lowercase: true },
    subjectEmailHash: { type: String, required: true, index: true },
    subjectGoogleSub: { type: String, default: null }, // set when the subject accepts the invite; null until then
    questions: { type: [questionSchema], required: true },
    chat: { type: [chatTurnSchema], default: [] }, // private to the asker: the chat that led to this round
    purpose: { ...encryptedString, default: '' }, // private to the asker: why they ask, from `chat`; see services/requests/purpose.ts
    language: { type: String, default: '' },
    status: { type: String, enum: REQUEST_STATUS_VALUES, default: REQUEST_STATUS.pendingInvite },
    inviteToken: { type: String, default: null, index: true },
    inviteTokens: { type: [inviteTokenSchema], default: [] },
    activityAt: { type: Date, default: Date.now }, // see services/requests/activity.ts
    decidedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    answerUnseen: { type: Boolean, default: false }, // an answer landed that the asker hasn't opened yet
    answerSeenBy: { type: [String], default: [] }, // on a team request: email hashes of the members who opened the latest answer
    questionUnseen: { type: Boolean, default: false },
    askerHiddenAt: { type: Date, default: null },
    usageNoticeAt: { type: Date, default: null },
    usageNoticeDue: { type: Boolean, default: false },
    checkBlockedAt: { type: Date, default: null },
    checkUnblockedAt: { type: Date, default: null },
    undeliveredAt: { type: Date, default: null },
    deliveryDelayedAt: { type: Date, default: null },
    inviteMessageIds: { type: [String], default: [], index: true },
    deliveredMessageIds: { type: [String], default: [] },
    subjectHiddenAt: { type: Date, default: null },
    askerTitle: { type: String, default: null }, // the asker's private name for the chat, shown only to them
    subjectTitle: { type: String, default: null }, // the subject's private name for the chat, shown only to them
    deployment: { type: String, default: DEPLOYMENT_MODE },
  },
  { collection: 'requests', timestamps: true },
);

requestSchema.plugin(mongooseLeanGetters, { defaultLeanOptions: { getters: true } });
requestSchema.index({ requesterEmailHash: 1, subjectEmailHash: 1, createdAt: 1 });
// One waiting chat per person, held by the database so concurrent sends can't open two.
requestSchema.index(
  { requesterEmailHash: 1, subjectEmailHash: 1 },
  {
    unique: true,
    name: 'personal_waiting_chat',
    partialFilterExpression: {
      status: { $in: [REQUEST_STATUS.pendingInvite, REQUEST_STATUS.accepted, REQUEST_STATUS.running] },
      askerHiddenAt: { $type: 'null' },
      teamId: { $type: 'null' },
    },
  },
);
requestSchema.index(
  { teamId: 1, subjectEmailHash: 1 },
  {
    unique: true,
    name: 'team_waiting_chat',
    partialFilterExpression: {
      status: { $in: [REQUEST_STATUS.pendingInvite, REQUEST_STATUS.accepted, REQUEST_STATUS.running] },
      askerHiddenAt: { $type: 'null' },
      teamId: { $type: 'string' },
    },
  },
);
requestSchema.index({ requesterEmailHash: 1, activityAt: -1 });
requestSchema.index({ teamId: 1, activityAt: -1 });
requestSchema.index({ subjectEmailHash: 1, activityAt: -1 });
requestSchema.index({ subjectGoogleSub: 1, activityAt: -1 });
requestSchema.index({ 'inviteTokens.hash': 1 });
requestSchema.index({ 'questions.shareCode': 1 });

export const RequestModel = mongoose.model<RequestDocument>('Request', requestSchema);
