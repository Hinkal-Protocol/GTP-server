import {
  CHECK_DEPTH,
  CHECK_PAYER,
  type InboxRequest,
  type RequestFileMeta,
  type RequestQuestion,
  type SentRequest,
  type Team,
} from '@gtp/shared';
import { lookupHash } from '@/functions/crypto/encryption';
import { answerResultUrl } from '@/functions/http';
import type { QuestionRecord, RequestDocument } from '@/types';
import { methodCardFor } from '../verification/policy/method-cards';
import { checkStatusOf, hasRunningCheck, isCheckBlocked, liveStatusOf } from './check-state';
import { askerWording } from './requests';

const fileView = ({ fileId, name, mimeType, size, sha256 }: RequestFileMeta): RequestFileMeta => ({
  fileId,
  name,
  mimeType,
  size,
  sha256,
});

const askedByNameOf = (
  { requesterName, questions }: Pick<RequestDocument, 'requesterName' | 'questions'>,
  { askedByName }: QuestionRecord,
): string | undefined =>
  askedByName ?? (questions.some((question) => question.askedByName) ? requesterName : undefined);

// The subject reads the restated question and sees their own check; the asker reads their own wording.
export const requestQuestionView = (
  request: Pick<RequestDocument, 'requestId' | 'requesterName' | 'questions'>,
  question: QuestionRecord,
  asSubject: boolean,
  owner = true,
): RequestQuestion => ({
  questionId: question.questionId,
  question: asSubject ? question.predicate.question : askerWording(question),
  ...(owner && question.document && { files: question.document.files.map(fileView) }),
  method: methodCardFor(),
  decision: question.decision,
  declineNote: question.declineNote ?? null,
  comment: question.comment
    ? {
        text: question.comment.text,
        addedAt: question.comment.addedAt.toISOString(),
        editedAt: question.comment.editedAt?.toISOString() ?? null,
      }
    : null,
  artifact: question.artifact ?? null,
  proofUrl: question.artifact ? answerResultUrl(request.requestId, question.questionId) : null,
  isPublic: question.isPublic,
  shares: owner
    ? (question.shares ?? []).map((share) => ({
        email: share.email,
        state: share.state,
        requestedAt: share.requestedAt.toISOString(),
      }))
    : undefined,
  check: asSubject ? checkStatusOf(question) : null,
  ...(asSubject &&
    !question.artifact && {
      savedChoice: { depth: question.depth ?? CHECK_DEPTH.standard, exclusions: question.exclusions ?? '' },
    }),
  ...(asSubject &&
    question.exclusionsOwnNote &&
    question.exclusionsNote === question.artifact?.disclosure.excluded && {
      excludedOwn: question.exclusionsOwnNote,
    }),
  ...(owner &&
    !asSubject &&
    question.artifact &&
    question.paidBy &&
    question.paidBy !== CHECK_PAYER.asker && { paidBy: question.paidBy }),
  addedAt: question.addedAt?.toISOString() ?? null,
  ...(owner && { askedByName: askedByNameOf(request, question) }),
  ...(owner && question.askedByEmail && { askedByEmail: question.askedByEmail }),
});

// The same view getRequestForSubject gives its owner, so a chat can render straight from the side panel lists.
const listedRequestView = (row: RequestDocument, asSubject: boolean, subjectName: string) => ({
  requestId: row.requestId,
  teamId: row.teamId ?? null,
  requesterName: row.requesterName,
  requesterEmail: row.requesterEmail,
  subjectName,
  subjectEmail: row.subjectEmail,
  status: liveStatusOf(row),
  questions: row.questions.map((question) => requestQuestionView(row, question, asSubject)),
  createdAt: row.createdAt.toISOString(),
  decidedAt: row.decidedAt?.toISOString() ?? null,
  cancelledAt: row.cancelledAt?.toISOString() ?? null,
  activityAt: row.activityAt.toISOString(),
  isSubject: asSubject,
  isRequester: !asSubject,
  ...(row.language && { language: row.language }),
});

// A team's answer is unread for each member until that member opens it.
const answerUnseenBy = (row: RequestDocument, viewerEmail: string): boolean =>
  row.answerUnseen && (!row.teamId || !(row.answerSeenBy ?? []).includes(lookupHash(viewerEmail)));

export const sentRequestView = (row: RequestDocument, subjectName: string, viewer: string): SentRequest => ({
  ...listedRequestView(row, false, subjectName),
  chat: row.chat ?? [],
  unseen: answerUnseenBy(row, viewer),
  title: row.askerTitle ?? null,
  checkBlocked: isCheckBlocked(row),
  checkRunning: hasRunningCheck(row),
  checkUnblocked: Boolean(row.checkUnblockedAt),
  undelivered: Boolean(row.undeliveredAt),
});

export const inboxRequestView = (
  row: RequestDocument,
  subjectName: string,
  firstFromAsker: boolean,
  askerTeam: Pick<Team, 'name' | 'picture'> | null,
): InboxRequest => ({
  ...listedRequestView(row, true, subjectName),
  askerTeamName: askerTeam?.name ?? null,
  askerTeamPicture: askerTeam?.picture ?? null,
  unseen: row.questionUnseen,
  title: row.subjectTitle ?? null,
  firstFromAsker,
  checkUnblocked: Boolean(row.checkUnblockedAt),
});
