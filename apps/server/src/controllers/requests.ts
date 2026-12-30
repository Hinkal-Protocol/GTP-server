import { Request, Response } from 'express';
import {
  type AddQuestionsInput,
  ANSWER_SHARE_STATE,
  type AnswerVisibilityResult,
  API_ERROR_CODES,
  CHAT_FILES_MAX,
  CHAT_FILES_MAX_BYTES,
  type ChatTitleInput,
  type ChatTurn,
  CHECK_STATE,
  cleanChatTitle,
  type CreateRequestQuestionInput,
  type CreateRequestsInput,
  type DecisionsInput,
  DECLINE_NOTE_MAX_LENGTH,
  type DeliverabilityResponse,
  EMAIL_PATTERN,
  type HideReceivedChatInput,
  HttpStatus,
  MAX_RECIPIENTS,
  NON_GOOGLE_EMAIL_PATTERN,
  QUESTION_DECISION,
  QUESTION_MAX_LENGTH,
  type QuestionDecision,
  REQUEST_QUESTIONS_MAX,
  REQUEST_STATUS,
  type RequestProgress,
  type RequestsAttention,
  type SentToMany,
} from '@gtp/shared';
import { trusted } from 'mongoose';
import {
  ASKER_ERRORS,
  ASKER_OUTCOME,
  CHECK_STALE_MS,
  DEFAULT_REQUESTER_NAME,
  EMAIL_CODE_ERRORS,
  ERROR_MESSAGES,
  INVITE_ERRORS,
  MONGO_DUPLICATE_KEY,
  QUESTION_ERRORS,
  REQUEST_CHAT_MAX_CHARS,
  REQUEST_ERRORS,
  REQUEST_LIST_LIMIT,
  REQUEST_SEARCH_MAX_LENGTH,
  TEAM_ERRORS,
  UTM_EVENT,
} from '@/constants';
import { deleteShareImage } from '@/API';
import { PredicateUnavailableError } from '@/errors';
import { lookupHash } from '@/functions/crypto/encryption';
import { sha256 } from '@/functions/crypto/hash';
import { undeliverableReason } from '@/functions/mail';
import { chatFiles, fileIdsOf, Logger, nameFromEmail } from '@/functions/utils';
import { requireSession, sessionFromRequest } from '@/middlewares/requireSession';
import { AccountModel, RequestModel } from '@/models';
import { verifiedEmailFrom } from '@/services/auth/email-code';
import { sessionAccountsOf } from '@/services/auth/google-auth';
import { sessionEntriesFrom } from '@/services/auth/session-cookie';
import { blockEmail, blockRefusal, isBlockedBy, recipientRefusal } from '@/services/blocked-emails/blocked-emails';
import { chatTurns } from '@/services/questions/chat-turns';
import { renameChatForAsker, renameChatForSubject } from '@/services/requests/chat-title';
import { hasRunningCheck, isCheckBlocked, liveStatusOf } from '@/services/requests/check-state';
import { hideChatForAsker, hideChatForSubject, idleUnanswered } from '@/services/requests/hide-chat';
import { hasOpenQuestions, isAccepted, isDecided, isTerminal } from '@/services/requests/invite';
import { touched } from '@/services/requests/activity';
import { languageCode } from '@/services/chat-copy/chat-copy';
import { sendAddedQuestionEmail, sendAskerEmail, sendInviteEmail } from '@/services/requests/notifications';
import { notePurpose } from '@/services/requests/purpose';
import {
  fileHashesOf,
  foundFilesOf,
  loadedFilesOf,
  type PreparedDocument,
  prepareDocument,
  requestFileOf,
  saveRequestFiles,
} from '@/services/requests/request-files';
import { inboxRequestView, requestQuestionView, sentRequestView } from '@/services/requests/request-views';
import {
  addedBy,
  addRefusal,
  askerSees,
  askerTeamOf,
  canReadRound,
  mayHideChat,
  mayManageRound,
  type Person,
} from '@/services/requests/team-access';
import { prepareShareImage, shareLinkOf } from '@/services/share/share-link';
import { PERSONAL_SPACE, type Space, spaceOf } from '@/services/teams/space';
import { teamFacesOf } from '@/services/teams/teams';
import { usageRevisionOf } from '@/services/usage/balances';
import { askerPayerOf } from '@/services/usage/payer';
import { teamPayer } from '@/services/usage/spend';
import { recordUtmActivity } from '@/services/utm/utm';
import {
  askerScope,
  askerWording,
  chatFilter,
  type ChatOwner,
  findQuestion,
  findRequest,
  firstAskedIds,
  hasChat,
  inboxFilter,
  isAskerOf,
  isSubjectOf,
  latestActivity,
  newQuestionId,
  newRequestId,
  newShareCode,
  pendingRequestsPage,
  receivedPosition,
  receivedRequestsPage,
  requestCapError,
  sentFilter,
  sentPosition,
  sentRequestsPage,
  subjectCharacterOf,
  subjectNameOf,
  subjectNames,
  unseenAnswerContactCount,
  waitingContactCount,
  waitingInChat,
} from '@/services/requests/requests';
import { noteQuestionCancelled, sendDueUsageNotice } from '@/services/requests/usage-notice';
import type { AccountDocument, QuestionRecord, RequestDocument, RequestFileDocument } from '@/types';
import { compilePredicate } from '@/services/verification/predicate/compile-predicate';

const questionRecordFrom = async (
  input: CreateRequestQuestionInput,
): Promise<{ record: QuestionRecord; readable: boolean; secret: boolean } | null> => {
  const asked = (typeof input?.question === 'string' ? input.question : '').trim();
  if (!asked) return null;

  const { predicate, readable, secret } = await compilePredicate(asked);
  return {
    readable,
    secret,
    record: {
      questionId: newQuestionId(),
      shareCode: newShareCode(),
      predicate,
      decision: QUESTION_DECISION.pending,
      artifact: null,
      check: null,
      isPublic: false,
    },
  };
};

// With several questions, say which one the screening refused.
const RESPONDED_DECISIONS: QuestionDecision[] = [QUESTION_DECISION.accepted, QUESTION_DECISION.declined];

const isResponded = (question: QuestionRecord): boolean => RESPONDED_DECISIONS.includes(question.decision);

const comparable = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[?.!,\s]+/g, ' ')
    .trim();

const questionKey = (text: string, fileHashes: string[] = []): string =>
  [comparable(text), ...[...fileHashes].sort()].join('\n');

const inputFileHashes = (input: CreateRequestQuestionInput): string[] =>
  (chatFiles(input?.files) ?? []).map((file) => sha256(Buffer.from(file.data, 'base64')));

const recordFileHashes = (question: QuestionRecord): string[] =>
  question.document?.files.map((file) => file.sha256) ?? [];

const takenKeys = (found: RequestDocument): Set<string> =>
  new Set(
    found.questions
      .filter((question) => question.decision !== QUESTION_DECISION.cancelled)
      .map((question) => questionKey(askerWording(question), recordFileHashes(question))),
  );

const questionNumbers = (indexes: number[]): string => {
  const numbers = indexes.map((index) => index + 1);
  return numbers.length > 1
    ? `Questions ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`
    : `Question ${numbers[0]}`;
};

const numberedError = (message: string, indexes: number[], total: number): string =>
  total > 1 ? `${questionNumbers(indexes)}: ${message}` : message;

interface Screened {
  questions?: QuestionRecord[];
  status?: HttpStatus;
  error?: string;
  code?: string;
  unreadable?: number[];
}

const unreadableAt = (unreadable: number[], one: string, many: string, total: number): Screened => ({
  status: HttpStatus.BadRequest,
  error: numberedError(unreadable.length > 1 ? many : one, unreadable, total),
  unreadable,
});

const checkQuestionInputs = (inputs: unknown): Screened | null => {
  if (!Array.isArray(inputs) || !inputs.length) {
    return { status: HttpStatus.BadRequest, error: REQUEST_ERRORS.questionRequired };
  }
  if (inputs.length > REQUEST_QUESTIONS_MAX) {
    return { status: HttpStatus.BadRequest, error: REQUEST_ERRORS.questionsTooMany };
  }
  const questions = inputs as CreateRequestQuestionInput[];
  const tooLong = questions.some(
    (input) => typeof input?.question === 'string' && input.question.trim().length > QUESTION_MAX_LENGTH,
  );
  if (tooLong) return { status: HttpStatus.BadRequest, error: QUESTION_ERRORS.tooLong };
  const badFiles = questions.some(
    (input) => (input?.files !== undefined && !chatFiles(input.files)?.length) || !fileIdsOf(input?.fileIds),
  );
  if (badFiles || !chatFiles(questions.flatMap((input) => input?.files ?? []))) {
    return { status: HttpStatus.BadRequest, error: QUESTION_ERRORS.files };
  }
  const fileCount = new Set(
    questions.flatMap((input) => [...inputFileHashes(input), ...(fileIdsOf(input?.fileIds) ?? [])]),
  ).size;
  if (fileCount > CHAT_FILES_MAX) return { status: HttpStatus.BadRequest, error: QUESTION_ERRORS.files };
  const asked = questions.map((input) =>
    typeof input?.question === 'string'
      ? questionKey(input.question, [...inputFileHashes(input), ...(fileIdsOf(input?.fileIds) ?? [])])
      : '',
  );
  const repeated = asked.findIndex((value, index) => value && asked.indexOf(value) < index);
  if (repeated >= 0) {
    return {
      status: HttpStatus.BadRequest,
      error: numberedError(REQUEST_ERRORS.alreadyAsked, [repeated], asked.length),
    };
  }
  return null;
};

const documentOf = (
  input: CreateRequestQuestionInput,
  uploaded: Map<string, RequestFileDocument>,
): Promise<PreparedDocument | null> | undefined => {
  const files = input?.files === undefined ? [] : (chatFiles(input.files) ?? []);
  const stored = (fileIdsOf(input?.fileIds) ?? []).flatMap((fileId) => uploaded.get(fileId) ?? []);
  const asked = typeof input?.question === 'string' ? input.question.trim() : '';
  return files.length || stored.length ? prepareDocument(asked, files, stored) : undefined;
};

const filesBytes = (inputs: CreateRequestQuestionInput[], uploaded: Map<string, RequestFileDocument>): number =>
  [...uploaded.values()].reduce((total, file) => total + file.size, 0) +
  [
    ...new Map(
      inputs
        .flatMap((input) => chatFiles(input?.files) ?? [])
        .map((file) => [file.data, Buffer.byteLength(file.data, 'base64')]),
    ).values(),
  ].reduce((total, size) => total + size, 0);

const compileQuestions = async (
  inputs: CreateRequestQuestionInput[],
  owner: string | null,
  asker: ChatOwner,
): Promise<Screened> => {
  const found = await foundFilesOf(
    owner,
    inputs.flatMap((input) => fileIdsOf(input?.fileIds) ?? []),
    asker,
  );
  const missing = inputs.flatMap((input, index) =>
    (fileIdsOf(input?.fileIds) ?? []).some((fileId) => !found.some((file) => file.fileId === fileId)) ? [index] : [],
  );
  if (missing.length) {
    return unreadableAt(missing, QUESTION_ERRORS.fileMissing, QUESTION_ERRORS.filesMissing, inputs.length);
  }
  const uploaded = await loadedFilesOf(found);
  if (filesBytes(inputs, uploaded) > CHAT_FILES_MAX_BYTES) {
    return { status: HttpStatus.BadRequest, error: QUESTION_ERRORS.files };
  }
  const [compiled, documents] = await Promise.all([
    Promise.all(inputs.map(questionRecordFrom)),
    Promise.all(inputs.map((input) => documentOf(input, uploaded))),
  ]);
  if (compiled.some((question) => question === null)) {
    return { status: HttpStatus.BadRequest, error: REQUEST_ERRORS.questionRequired };
  }
  const secrets = compiled.flatMap((question, index) => (question?.secret ? [index] : []));
  if (secrets.length) {
    return unreadableAt(secrets, QUESTION_ERRORS.questionSecret, QUESTION_ERRORS.questionsSecret, compiled.length);
  }
  const nonsense = compiled.flatMap((question, index) => (question?.readable ? [] : [index]));
  if (nonsense.length) {
    return unreadableAt(
      nonsense,
      QUESTION_ERRORS.questionUnreadable,
      QUESTION_ERRORS.questionsUnreadable,
      compiled.length,
    );
  }
  const unreadable = documents.flatMap((document, index) => (document === null ? [index] : []));
  if (unreadable.length) {
    return unreadableAt(unreadable, QUESTION_ERRORS.fileUnreadable, QUESTION_ERRORS.filesUnreadable, compiled.length);
  }
  await saveRequestFiles(documents.flatMap((document) => document?.files ?? []));
  return {
    questions: compiled.flatMap((question, index) => {
      const prepared = documents[index];
      return question ? [{ ...question.record, ...(prepared && { document: prepared.document }) }] : [];
    }),
  };
};

const spaceOrRefuse = async (req: Request, res: Response, session: Person): Promise<Space | null> => {
  const space = await spaceOf(req, session);
  if (!space)
    res.status(HttpStatus.Forbidden).json({ error: TEAM_ERRORS.notMember, code: API_ERROR_CODES.notTeamMember });
  return space;
};

const ownerIn = (session: Person, space: Space): ChatOwner => ({
  requesterEmail: session.email.toLowerCase(),
  teamId: space.teamId,
});

const openRequest = async (
  requesterName: string,
  owner: ChatOwner,
  subjectEmail: string,
  questions: QuestionRecord[],
  chat: ChatTurn[] | undefined,
  language: unknown,
): Promise<RequestDocument | null> => {
  const followUp = await hasChat(owner, subjectEmail);
  const created = await RequestModel.create({
    requestId: newRequestId(),
    requesterName,
    requesterEmail: owner.requesterEmail,
    requesterEmailHash: lookupHash(owner.requesterEmail),
    teamId: owner.teamId ?? null,
    subjectEmail: subjectEmail.trim(),
    subjectEmailHash: lookupHash(subjectEmail),
    questions,
    chat: chatTurns(chat, REQUEST_CHAT_MAX_CHARS),
    language: languageCode(language),
    status: REQUEST_STATUS.pendingInvite,
    questionUnseen: true,
  }).catch((error: { code?: number }) => {
    // A concurrent send already opened the waiting chat for this person.
    if (error?.code === MONGO_DUPLICATE_KEY) return null;
    throw error;
  });
  if (!created) return null;
  notePurpose(created);
  recordUtmActivity({
    email: owner.requesterEmail,
    event: UTM_EVENT.questions,
    questionCount: questions.length,
    refId: created.requestId,
  });
  await sendInviteEmail(created, followUp);
  return created;
};

export const createRequest = async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as {
      questions?: CreateRequestQuestionInput[];
      chat?: ChatTurn[];
      language?: unknown;
      requesterEmail?: string;
      subjectEmail?: string;
    };

    if (!body.subjectEmail || !EMAIL_PATTERN.test(body.subjectEmail)) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.questionRequired });
    }
    const invalid = checkQuestionInputs(body.questions);
    if (invalid) return res.status(invalid.status ?? HttpStatus.BadRequest).json({ error: invalid.error });

    const session = await sessionFromRequest(req);
    const requesterEmail = session?.email ?? (body.requesterEmail ?? '').trim().toLowerCase();
    if (!EMAIL_PATTERN.test(requesterEmail)) {
      return res.status(HttpStatus.BadRequest).json({ error: ASKER_ERRORS.requesterEmailRequired });
    }
    if (!session && NON_GOOGLE_EMAIL_PATTERN.test(requesterEmail)) {
      return res.status(HttpStatus.BadRequest).json({ error: EMAIL_CODE_ERRORS.unsupportedEmail });
    }
    if (!session && verifiedEmailFrom(req) !== requesterEmail) {
      return res
        .status(HttpStatus.Forbidden)
        .json({ error: EMAIL_CODE_ERRORS.unverified, code: API_ERROR_CODES.emailUnverified });
    }
    if (await isBlockedBy(requesterEmail, { subjectEmail: body.subjectEmail })) {
      return res
        .status(HttpStatus.Forbidden)
        .json({ error: REQUEST_ERRORS.blocked, code: API_ERROR_CODES.recipientBlocked });
    }
    const space = session ? await spaceOrRefuse(req, res, session) : PERSONAL_SPACE;
    if (!space) return undefined;
    const owner: ChatOwner = { requesterEmail, teamId: space.teamId };

    const waiting = await waitingInChat(owner, body.subjectEmail);
    if (waiting) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.chatWaiting, requestId: waiting });
    }
    const capError = await requestCapError(requesterEmail, body.subjectEmail);
    if (capError) return res.status(HttpStatus.TooManyRequests).json({ error: capError });
    const unreachable = await undeliverableReason(body.subjectEmail);
    if (unreachable) {
      return res.status(HttpStatus.BadRequest).json({ error: unreachable, code: API_ERROR_CODES.undeliverable });
    }

    const { questions, status, ...refused } = await compileQuestions(
      body.questions ?? [],
      session?.googleSub ?? null,
      owner,
    );
    if (!questions) return res.status(status ?? HttpStatus.BadRequest).json(refused);

    const account =
      session ?? (await AccountModel.findOne({ emailHash: lookupHash(requesterEmail) }, { displayName: 1 }));
    const requesterName = account?.displayName.trim() || nameFromEmail(requesterEmail) || DEFAULT_REQUESTER_NAME;
    const created = await openRequest(requesterName, owner, body.subjectEmail, questions, body.chat, body.language);
    if (!created) {
      const requestId = await waitingInChat(owner, body.subjectEmail);
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.chatWaiting, requestId });
    }

    return res.status(HttpStatus.Created).json(sentRequestView(created, await subjectNameOf(created), requesterEmail));
  } catch (error) {
    Logger.error('request creation failed:', error);
    const message =
      error instanceof PredicateUnavailableError ? REQUEST_ERRORS.screeningUnavailable : REQUEST_ERRORS.createFailed;
    return res.status(HttpStatus.BadGateway).json({ error: message });
  }
};

const withFreshIds = (questions: QuestionRecord[]): QuestionRecord[] =>
  questions.map((question) => ({ ...question, questionId: newQuestionId(), shareCode: newShareCode() }));

const joinWaiting = async (
  session: Person & Pick<AccountDocument, 'displayName'>,
  requestId: string,
  questions: QuestionRecord[],
): Promise<RequestDocument | string> => {
  const found = await findRequest(requestId);
  if (!found || isTerminal(found) || found.questions.some(isResponded)) return REQUEST_ERRORS.addAfterAccept;
  const refusal = await addRefusal(session, found);
  if (refusal) return refusal;
  const taken = takenKeys(found);
  const fresh = questions.filter(
    (question) => !taken.has(questionKey(askerWording(question), recordFileHashes(question))),
  );
  if (!fresh.length) return REQUEST_ERRORS.alreadyAsked;
  if (found.questions.length + fresh.length > REQUEST_QUESTIONS_MAX) return REQUEST_ERRORS.questionsTooMany;
  const by = addedBy(session, found);
  const updated = await RequestModel.findOneAndUpdate(
    {
      requestId,
      status: trusted({ $ne: REQUEST_STATUS.completed }),
      'questions.decision': trusted({ $nin: RESPONDED_DECISIONS }),
    },
    {
      $push: { questions: { $each: fresh.map((question) => ({ ...question, ...by, addedAt: new Date() })) } },
      $set: { questionUnseen: true, ...touched() },
    },
    { new: true },
  );
  if (!updated) return REQUEST_ERRORS.addAfterAccept;
  recordUtmActivity({ email: session.email, event: UTM_EVENT.questions, questionCount: fresh.length });
  await sendAddedQuestionEmail(updated, fresh.length, by.askedByName);
  return updated;
};

const recipientsFrom = (emails: unknown): string[] =>
  Array.isArray(emails)
    ? [...new Set(emails.map((email) => (typeof email === 'string' ? email.trim().toLowerCase() : '')))]
    : [];

export const createRequests = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const body = (req.body ?? {}) as Partial<CreateRequestsInput>;
    const emails = recipientsFrom(body.subjectEmails);
    if (!emails.length || emails.some((email) => !EMAIL_PATTERN.test(email))) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.subjectEmailRequired });
    }
    if (emails.length > MAX_RECIPIENTS) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.tooManyRecipients });
    }
    const invalid = checkQuestionInputs(body.questions);
    if (invalid) return res.status(invalid.status ?? HttpStatus.BadRequest).json({ error: invalid.error });
    const space = await spaceOrRefuse(req, res, session);
    if (!space) return undefined;

    const owner = ownerIn(session, space);
    const { questions, status, ...refused } = await compileQuestions(body.questions ?? [], session.googleSub, owner);
    if (!questions) return res.status(status ?? HttpStatus.BadRequest).json(refused);

    const { requesterEmail } = owner;
    const requesterName = session.displayName || nameFromEmail(requesterEmail) || DEFAULT_REQUESTER_NAME;
    const result: SentToMany = { sent: [], failed: [] };
    const sendToOne = async (email: string): Promise<void> => {
      if (await isBlockedBy(requesterEmail, { subjectEmail: email })) {
        result.failed.push({ email, error: REQUEST_ERRORS.blocked });
        return;
      }
      const waiting = await waitingInChat(owner, email);
      if (waiting) {
        const joined = await joinWaiting(session, waiting, withFreshIds(questions));
        if (typeof joined === 'string') result.failed.push({ email, error: joined });
        else {
          result.sent.push({
            request: sentRequestView(joined, await subjectNameOf(joined), requesterEmail),
            joined: true,
          });
        }
        return;
      }
      const blocked = (await requestCapError(requesterEmail, email)) || (await undeliverableReason(email));
      if (blocked) {
        result.failed.push({ email, error: blocked });
        return;
      }
      const created = await openRequest(requesterName, owner, email, withFreshIds(questions), body.chat, body.language);
      if (!created) {
        result.failed.push({ email, error: REQUEST_ERRORS.chatWaiting });
        return;
      }
      result.sent.push({
        request: sentRequestView(created, await subjectNameOf(created), requesterEmail),
        joined: false,
      });
    };
    for (const email of emails) {
      try {
        await sendToOne(email);
      } catch (error) {
        Logger.error('sending to one of several recipients failed:', error);
        result.failed.push({ email, error: REQUEST_ERRORS.createFailed });
      }
    }
    if (!result.sent.length) {
      const crashed = result.failed.some((failure) => failure.error === REQUEST_ERRORS.createFailed);
      const error = result.failed.map((failure) => `${failure.email}: ${failure.error}`).join(' ');
      return res.status(crashed ? HttpStatus.BadGateway : HttpStatus.BadRequest).json({ error });
    }
    return res.status(HttpStatus.Created).json(result);
  } catch (error) {
    Logger.error('sending to several recipients failed:', error);
    const message =
      error instanceof PredicateUnavailableError ? REQUEST_ERRORS.screeningUnavailable : REQUEST_ERRORS.createFailed;
    return res.status(HttpStatus.BadGateway).json({ error: message });
  }
};

const refuseNamingOwner = async (
  req: Request,
  res: Response,
  canRead: (account: AccountDocument) => boolean | Promise<boolean>,
) => {
  const signedIn = (await sessionAccountsOf(sessionEntriesFrom(req))).filter(({ live }) => live);
  const readable = await Promise.all(signedIn.map(({ account }) => canRead(account)));
  const accountId = signedIn.find((_session, index) => readable[index])?.account.googleSub;
  return res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse, accountId });
};

const sendRequestView = async (req: Request, res: Response, requestId: string, questionId: unknown) => {
  try {
    const found = await findRequest(requestId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });

    const optionalSession = await sessionFromRequest(req);
    const hasAccess =
      Boolean(optionalSession && isSubjectOf(optionalSession, found) && !found.subjectHiddenAt) ||
      (await askerSees(optionalSession, found));

    const shared = typeof questionId === 'string' ? findQuestion(found, questionId) : undefined;
    const sharedWith = ({ email }: Pick<AccountDocument, 'email'>): boolean =>
      Boolean(
        shared?.shares?.some(
          (share) => share.email === email.toLowerCase() && share.state === ANSWER_SHARE_STATE.approved,
        ),
      );
    const approved = Boolean(optionalSession && sharedWith(optionalSession));
    if ((shared?.isPublic || approved || hasAccess) && shared?.artifact) {
      return res.status(HttpStatus.Ok).json({
        requestId: found.requestId,
        requesterName: '',
        subjectName: await subjectNameOf(found),
        subjectEmail: found.subjectEmail,
        subjectCharacter: await subjectCharacterOf(found),
        status: liveStatusOf(found),
        questions: [requestQuestionView(found, shared, false, false)],
        createdAt: found.createdAt,
        publicView: true,
        ...(found.language && { language: found.language }),
      });
    }

    const session = await requireSession(req, res);
    if (!session) return undefined;

    const subjectRole = isSubjectOf(session, found);
    const requesterRole = await isAskerOf(session, found);
    if (!subjectRole && !requesterRole) {
      return await refuseNamingOwner(
        req,
        res,
        (account) => isSubjectOf(account, found) || sharedWith(account) || isAskerOf(account, found),
      );
    }
    const isSubject = subjectRole && !found.subjectHiddenAt;
    const isRequester = requesterRole && !found.askerHiddenAt;
    if (!isSubject && !isRequester) {
      return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    }

    return res.status(HttpStatus.Ok).json({
      requestId: found.requestId,
      requesterName: found.requesterName,
      subjectName: await subjectNameOf(found),
      subjectEmail: found.subjectEmail,
      status: liveStatusOf(found),
      questions: found.questions.map((question) => requestQuestionView(found, question, isSubject)),
      createdAt: found.createdAt,
      decidedAt: found.decidedAt,
      cancelledAt: found.cancelledAt,
      requesterEmail: found.requesterEmail,
      teamId: found.teamId ?? null,
      ...(await askerTeamOf(found)),
      isSubject,
      isRequester,
      ...(found.language && { language: found.language }),
    });
  } catch (error) {
    Logger.error('loading a request failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getRequestForSubject = (req: Request, res: Response) =>
  sendRequestView(req, res, String(req.params.requestId), req.query.questionId);

export const getRequestByShareCode = async (req: Request, res: Response) => {
  try {
    const code = String(req.params.code);
    const found = await RequestModel.findOne(
      { 'questions.shareCode': code },
      { requestId: 1, 'questions.$': 1 },
    ).lean();
    const questionId = found?.questions[0]?.questionId;
    if (!found || !questionId) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    return await sendRequestView(req, res, found.requestId, questionId);
  } catch (error) {
    Logger.error('loading a request by share code failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getRequestProgress = async (req: Request, res: Response) => {
  try {
    const session = await sessionFromRequest(req);
    const verifiedEmail = verifiedEmailFrom(req);
    if (!session && !verifiedEmail) {
      return res.status(HttpStatus.Unauthorized).json({ error: ERROR_MESSAGES.signInRequired });
    }

    const found = await findRequest(req.params.requestId);
    const allowed = found && (await canReadRound(session, verifiedEmail, found));
    if (!found || !allowed) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });

    const progress: RequestProgress = {
      requestId: found.requestId,
      subjectName: await subjectNameOf(found),
      requesterEmail: found.requesterEmail,
      status: liveStatusOf(found),
      questions: found.questions.map((question) => ({
        questionId: question.questionId,
        question: askerWording(question),
        decision: question.decision,
        addedAt: question.addedAt?.toISOString() ?? null,
      })),
      createdAt: found.createdAt.toISOString(),
      decidedAt: found.decidedAt?.toISOString() ?? null,
      cancelledAt: found.cancelledAt?.toISOString() ?? null,
      checkBlocked: isCheckBlocked(found),
      checkRunning: hasRunningCheck(found),
      checkUnblocked: Boolean(found.checkUnblockedAt),
      undelivered: Boolean(found.undeliveredAt),
      deliveryDelayed: Boolean(found.deliveryDelayedAt),
    };
    return res.status(HttpStatus.Ok).json(progress);
  } catch (error) {
    Logger.error('loading request progress failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const contentDisposition = (name: string): string =>
  `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)}`;

export const getRequestFile = async (req: Request, res: Response) => {
  try {
    const session = await sessionFromRequest(req);
    const verifiedEmail = verifiedEmailFrom(req);
    if (!session && !verifiedEmail) {
      return res.status(HttpStatus.Unauthorized).json({ error: ERROR_MESSAGES.signInRequired });
    }

    const found = await findRequest(req.params.requestId);
    const allowed = found && (await canReadRound(session, verifiedEmail, found));
    const { fileId } = req.params;
    const file = allowed && typeof fileId === 'string' ? await requestFileOf(found, fileId) : null;
    if (!file) return res.status(HttpStatus.NotFound).json({ error: QUESTION_ERRORS.fileNotFound });

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', contentDisposition(file.name));
    return res.status(HttpStatus.Ok).send(Buffer.from(file.data));
  } catch (error) {
    Logger.error('loading a request file failed:', error instanceof Error ? error.name : 'unknown');
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const pageQuery = (req: Request): { limit: number; cursor: string | undefined; search: string } => ({
  limit: Math.min(Math.max(Math.trunc(Number(req.query.limit)) || REQUEST_LIST_LIMIT, 1), REQUEST_LIST_LIMIT),
  cursor: typeof req.query.cursor === 'string' ? req.query.cursor : undefined,
  search:
    typeof req.query.search === 'string'
      ? req.query.search.replace(/\0/g, '').trim().slice(0, REQUEST_SEARCH_MAX_LENGTH)
      : '',
});

export const getRequestsActivity = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const space = await spaceOrRefuse(req, res, session);
    if (!space) return undefined;

    const [sent, received, usage] = await Promise.all([
      latestActivity(sentFilter(ownerIn(session, space))),
      latestActivity(inboxFilter(session)),
      usageRevisionOf(space.teamId ? teamPayer(space.teamId) : session.email.toLowerCase()),
    ]);
    return res.status(HttpStatus.Ok).json({ sent, received, usage });
  } catch (error) {
    Logger.error('loading request activity failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getRequestsAttention = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const space = await spaceOrRefuse(req, res, session);
    if (!space) return undefined;

    const [waiting, newAnswers] = await Promise.all([
      waitingContactCount(session),
      unseenAnswerContactCount(ownerIn(session, space)),
    ]);
    return res.status(HttpStatus.Ok).json({ waiting, newAnswers } satisfies RequestsAttention);
  } catch (error) {
    Logger.error('loading request attention failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const listSentRequests = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const space = await spaceOrRefuse(req, res, session);
    if (!space) return undefined;

    const { limit, cursor, search } = pageQuery(req);
    const { rows, nextCursor } = await sentRequestsPage(ownerIn(session, space), limit, cursor, search);
    const names = await subjectNames(rows);
    const requests = rows.map((row, index) => sentRequestView(row, names[index], session.email));
    return res.status(HttpStatus.Ok).json({ requests, nextCursor });
  } catch (error) {
    Logger.error('listing sent requests failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const inboxViews = async (rows: RequestDocument[]) => {
  const [names, firsts, teams] = await Promise.all([
    subjectNames(rows),
    firstAskedIds(rows),
    teamFacesOf(rows.map((row) => row.teamId)),
  ]);
  return rows.map((row, index) =>
    inboxRequestView(row, names[index], firsts.has(row.requestId), row.teamId ? (teams.get(row.teamId) ?? null) : null),
  );
};

export const listReceivedRequests = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const { limit, cursor, search } = pageQuery(req);
    const { rows, nextCursor } = await receivedRequestsPage(session, limit, cursor, search);
    const requests = await inboxViews(rows);
    return res.status(HttpStatus.Ok).json({ requests, nextCursor });
  } catch (error) {
    Logger.error('listing inbox failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getSentPosition = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    if (!(await isAskerOf(session, found))) {
      return await refuseNamingOwner(req, res, (account) => isAskerOf(account, found));
    }
    if (found.askerHiddenAt) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    return res
      .status(HttpStatus.Ok)
      .json({ index: await sentPosition(found, found.subjectEmail), teamId: found.teamId ?? null });
  } catch (error) {
    Logger.error('finding a sent request position failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getReceivedPosition = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    if (!isSubjectOf(session, found)) {
      return await refuseNamingOwner(req, res, (account) => isSubjectOf(account, found));
    }
    if (found.subjectHiddenAt) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    return res.status(HttpStatus.Ok).json({ index: await receivedPosition(session, found) });
  } catch (error) {
    Logger.error('finding a received request position failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const listPendingRequests = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const { limit, cursor } = pageQuery(req);
    const { rows, nextCursor } = await pendingRequestsPage(session, limit, cursor);
    const requests = await inboxViews(rows);
    return res.status(HttpStatus.Ok).json({ requests, nextCursor });
  } catch (error) {
    Logger.error('listing pending requests failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getWaitingChat = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const { subjectEmail } = (req.body ?? {}) as { subjectEmail?: unknown };
    if (typeof subjectEmail !== 'string' || !EMAIL_PATTERN.test(subjectEmail.trim())) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.subjectEmailRequired });
    }
    const space = await spaceOrRefuse(req, res, session);
    if (!space) return undefined;
    const [requestId, subjectName] = await Promise.all([
      waitingInChat(ownerIn(session, space), subjectEmail),
      subjectNameOf({ subjectEmail: subjectEmail.trim().toLowerCase(), subjectGoogleSub: null }),
    ]);
    return res.status(HttpStatus.Ok).json({ requestId, subjectName });
  } catch (error) {
    Logger.error('looking up waiting chat failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const checkDeliverability = async (req: Request, res: Response) => {
  const { email } = (req.body ?? {}) as { email?: unknown };
  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.subjectEmailRequired });
  }
  const session = await sessionFromRequest(req);
  const { reason, blocked } = await recipientRefusal(email, session?.email ?? verifiedEmailFrom(req));
  return res.status(HttpStatus.Ok).json({ undeliverable: reason, blocked } satisfies DeliverabilityResponse);
};

// The subject marks every question at once: a request cannot be checked while any question is unmarked.
export const decideQuestions = async (req: Request, res: Response) => {
  try {
    const found = await findRequest(req.params.requestId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });

    const session = await requireSession(req, res);
    if (!session) return undefined;
    if (!isSubjectOf(session, found)) {
      return res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    }

    if (isTerminal(found)) return res.status(HttpStatus.Conflict).json({ error: ERROR_MESSAGES.alreadyAnswered });
    if (!isAccepted(found)) return res.status(HttpStatus.Conflict).json({ error: INVITE_ERRORS.notAccepted });
    if (found.subjectGoogleSub && found.subjectGoogleSub !== session.googleSub) {
      return res.status(HttpStatus.Forbidden).json({ error: INVITE_ERRORS.wrongAccount });
    }
    if (isDecided(found)) return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.decisionsAlreadyMade });

    const { decisions } = (req.body ?? {}) as Partial<DecisionsInput>;
    const accepting = new Map<string, boolean>();
    const notes = new Map<string, string>();
    for (const entry of Array.isArray(decisions) ? decisions : []) {
      if (typeof entry?.questionId === 'string' && typeof entry.accept === 'boolean') {
        accepting.set(entry.questionId, entry.accept);
        const note = typeof entry.note === 'string' ? entry.note.trim().slice(0, DECLINE_NOTE_MAX_LENGTH) : '';
        if (!entry.accept && note) notes.set(entry.questionId, note);
      }
    }
    const standing = found.questions.filter((question) => question.decision !== QUESTION_DECISION.cancelled);
    if (!standing.every((question) => accepting.has(question.questionId))) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.decisionsIncomplete });
    }

    for (const question of standing) {
      question.decision = accepting.get(question.questionId) ? QUESTION_DECISION.accepted : QUESTION_DECISION.declined;
      question.declineNote = notes.get(question.questionId) ?? null;
    }
    const declinedAll = standing.every((question) => question.decision === QUESTION_DECISION.declined);
    if (declinedAll) found.status = REQUEST_STATUS.completed;
    if (standing.some((question) => question.decision === QUESTION_DECISION.declined)) {
      found.answerUnseen = true;
      found.answerSeenBy = [];
    }
    found.decidedAt = new Date();
    found.set(touched());
    await found.save();
    if (declinedAll) await sendAskerEmail(found, ASKER_OUTCOME.declined);

    return res.status(HttpStatus.Ok).json({ status: liveStatusOf(found) });
  } catch (error) {
    Logger.error('deciding questions failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const reopenDecisions = async (req: Request, res: Response) => {
  try {
    const found = await findRequest(req.params.requestId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });

    const session = await requireSession(req, res);
    if (!session) return undefined;
    if (!isSubjectOf(session, found)) {
      return res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    }
    if (found.subjectGoogleSub && found.subjectGoogleSub !== session.googleSub) {
      return res.status(HttpStatus.Forbidden).json({ error: INVITE_ERRORS.wrongAccount });
    }

    const decided = [QUESTION_DECISION.accepted, QUESTION_DECISION.declined];
    const { modifiedCount } = await RequestModel.updateOne(
      {
        requestId: found.requestId,
        status: trusted({ $in: [REQUEST_STATUS.accepted, REQUEST_STATUS.running] }),
        'questions.decision': trusted({ $in: decided }),
        questions: trusted({
          $not: {
            $elemMatch: {
              $or: [
                { artifact: { $ne: null } },
                {
                  'check.state': CHECK_STATE.running,
                  'check.aliveAt': { $gte: new Date(Date.now() - CHECK_STALE_MS) },
                },
              ],
            },
          },
        }),
      },
      {
        $set: {
          'questions.$[decided].decision': QUESTION_DECISION.pending,
          'questions.$[decided].declineNote': null,
          'questions.$[decided].check': null,
          status: REQUEST_STATUS.accepted,
          answerUnseen: false,
          decidedAt: null,
          ...touched(),
        },
      },
      { arrayFilters: [{ 'decided.decision': { $in: decided } }] },
    );
    if (!modifiedCount) return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.decisionsLocked });

    return res.status(HttpStatus.Ok).json({ status: REQUEST_STATUS.accepted });
  } catch (error) {
    Logger.error('reopening decisions failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const addQuestion = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    const refusal = await addRefusal(session, found);
    if (refusal) return res.status(HttpStatus.Forbidden).json({ error: refusal });
    if (await isBlockedBy(session.email, found)) {
      return res
        .status(HttpStatus.Forbidden)
        .json({ error: REQUEST_ERRORS.blocked, code: API_ERROR_CODES.recipientBlocked });
    }
    if (isTerminal(found)) return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.addClosed });
    if (found.questions.some(isResponded)) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.addAfterAccept });
    }

    const { questions: inputs } = (req.body ?? {}) as AddQuestionsInput;
    const invalid = checkQuestionInputs(inputs);
    if (invalid) return res.status(invalid.status ?? HttpStatus.BadRequest).json({ error: invalid.error });
    const taken = takenKeys(found);
    const uploadedHashes = await fileHashesOf(inputs.flatMap((input) => fileIdsOf(input?.fileIds) ?? []));
    const hashesOf = (input: CreateRequestQuestionInput): string[] => [
      ...inputFileHashes(input),
      ...(fileIdsOf(input?.fileIds) ?? []).flatMap((fileId) => uploadedHashes.get(fileId) ?? []),
    ];
    const repeated = inputs.findIndex(
      (input) => typeof input?.question === 'string' && taken.has(questionKey(input.question, hashesOf(input))),
    );
    if (repeated >= 0) {
      return res
        .status(HttpStatus.Conflict)
        .json({ error: numberedError(REQUEST_ERRORS.alreadyAsked, [repeated], inputs.length) });
    }
    // Counts cancelled ones too, so adding and cancelling can't keep emailing the subject.
    if (found.questions.length + inputs.length > REQUEST_QUESTIONS_MAX) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.questionsTooMany });
    }
    const { questions: records = [], status, ...refused } = await compileQuestions(inputs, session.googleSub, found);
    if (!records.length) return res.status(status ?? HttpStatus.BadRequest).json(refused);

    const by = addedBy(session, found);
    const updated = await RequestModel.findOneAndUpdate(
      {
        requestId: found.requestId,
        status: trusted({ $ne: REQUEST_STATUS.completed }),
        'questions.decision': trusted({ $nin: RESPONDED_DECISIONS }),
      },
      {
        $push: { questions: { $each: records.map((record) => ({ ...record, ...by, addedAt: new Date() })) } },
        $set: { questionUnseen: true, ...touched() },
      },
      { new: true },
    );
    if (!updated) return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.addAfterAccept });
    recordUtmActivity({ email: session.email, event: UTM_EVENT.questions, questionCount: records.length });

    await sendAddedQuestionEmail(updated, records.length, by.askedByName);

    return res.status(HttpStatus.Created).json(sentRequestView(updated, await subjectNameOf(updated), session.email));
  } catch (error) {
    Logger.error('adding a question failed:', error);
    if (error instanceof PredicateUnavailableError) {
      return res.status(HttpStatus.BadGateway).json({ error: REQUEST_ERRORS.screeningUnavailable });
    }
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const cancelQuestion = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    const question = found && findQuestion(found, req.params.questionId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    if (!question) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    if (!(await mayManageRound(session, found, question))) {
      return res.status(HttpStatus.Forbidden).json({ error: REQUEST_ERRORS.notYourQuestion });
    }
    if (question.decision === QUESTION_DECISION.declined) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.cancelDeclined });
    }
    if (question.decision === QUESTION_DECISION.cancelled) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.alreadyCancelled });
    }

    const updated = await RequestModel.findOneAndUpdate(
      {
        requestId: found.requestId,
        status: trusted({ $ne: REQUEST_STATUS.completed }),
        questions: trusted({ $elemMatch: idleUnanswered(question.questionId) }),
      },
      { $set: { 'questions.$.decision': QUESTION_DECISION.cancelled, cancelledAt: new Date(), ...touched() } },
      { new: true },
    );
    if (!updated) return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.cancelNotAllowed });

    if (!hasOpenQuestions(updated)) {
      await RequestModel.updateOne({ requestId: updated.requestId }, { $set: { status: REQUEST_STATUS.completed } });
      updated.status = REQUEST_STATUS.completed;
    }
    await noteQuestionCancelled(updated, question.questionId, askerPayerOf(updated));
    await sendDueUsageNotice(updated.requestId);
    return res.status(HttpStatus.Ok).json({ status: liveStatusOf(updated) });
  } catch (error) {
    Logger.error('cancelling a question failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const setQuestionVisibility = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    const question = found && findQuestion(found, req.params.questionId);
    if (!found) return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    if (!question) return res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    if (!isSubjectOf(session, found)) {
      return res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    }

    const { isPublic } = (req.body ?? {}) as { isPublic?: unknown };
    if (typeof isPublic !== 'boolean') {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.visibilityInvalid });
    }
    if (isPublic && !question.artifact) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.notAnsweredYet });
    }

    await RequestModel.updateOne(
      { requestId: found.requestId, 'questions.questionId': question.questionId },
      { $set: { 'questions.$.isPublic': isPublic, ...(!isPublic && { 'questions.$.shareImage': null }) } },
    );
    if (!isPublic && question.shareImage) await deleteShareImage(question.shareImage);
    if (isPublic) await prepareShareImage(found.requestId, question.questionId);
    const body: AnswerVisibilityResult = { isPublic, link: isPublic ? shareLinkOf(found, question) : null };
    return res.status(HttpStatus.Ok).json(body);
  } catch (error) {
    Logger.error('changing question visibility failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const markRequestSeen = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    // The chat shows every request between the same two people, so all of them are seen together.
    const found = await findRequest(req.params.requestId);
    if (found && (await isAskerOf(session, found))) {
      await RequestModel.updateMany(
        chatFilter(found, found.subjectEmail),
        found.teamId ? { $addToSet: { answerSeenBy: lookupHash(session.email) } } : { $set: { answerUnseen: false } },
      );
    }
    return res.status(HttpStatus.Ok).json({});
  } catch (error) {
    Logger.error('marking request seen failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const markReceivedSeen = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const inbox = inboxFilter(session);
    const found = await RequestModel.findOne(
      { requestId: req.params.requestId, ...inbox },
      { requesterEmail: 1, teamId: 1 },
    );
    if (found) {
      await RequestModel.updateMany({ ...askerScope(found), ...inbox }, { $set: { questionUnseen: false } });
    }
    return res.status(HttpStatus.Ok).json({});
  } catch (error) {
    Logger.error('marking received request seen failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const hideSentChat = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    if (!found || !(await isAskerOf(session, found))) {
      return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    }
    if (!(await mayHideChat(session, found))) {
      return res.status(HttpStatus.Forbidden).json({ error: TEAM_ERRORS.adminOnly });
    }
    if (!(await hideChatForAsker(found, session.googleSub))) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.hideWhileChecking });
    }
    return res.status(HttpStatus.Ok).json({});
  } catch (error) {
    Logger.error('hiding a sent chat failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const hideReceivedChat = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    if (!found || !isSubjectOf(session, found)) {
      return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    }
    const { block } = (req.body ?? {}) as Partial<HideReceivedChatInput>;
    const refused = block === true ? await blockRefusal(session, found.requesterEmail) : null;
    if (refused) return res.status(HttpStatus.UnprocessableEntity).json({ error: refused });
    if (!(await hideChatForSubject(session, found))) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.hideWhileChecking });
    }
    if (block === true) await blockEmail(session, found.requesterEmail);
    return res.status(HttpStatus.Ok).json({});
  } catch (error) {
    Logger.error('hiding a received chat failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const titleFrom = (req: Request): string | null | undefined => {
  const { title } = (req.body ?? {}) as Partial<Record<keyof ChatTitleInput, unknown>>;
  return typeof title === 'string' ? cleanChatTitle(title) : undefined;
};

export const renameSentChat = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    if (!found || found.askerHiddenAt || !(await isAskerOf(session, found))) {
      return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    }
    const title = titleFrom(req);
    if (title === undefined) return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.titleInvalid });

    await renameChatForAsker(found, title);
    return res.status(HttpStatus.Ok).json({ title });
  } catch (error) {
    Logger.error('renaming a sent chat failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const renameReceivedChat = async (req: Request, res: Response) => {
  try {
    const session = await requireSession(req, res);
    if (!session) return undefined;

    const found = await findRequest(req.params.requestId);
    if (!found || !isSubjectOf(session, found) || found.subjectHiddenAt) {
      return res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    }
    const title = titleFrom(req);
    if (title === undefined) return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.titleInvalid });

    await renameChatForSubject(session, found, title);
    return res.status(HttpStatus.Ok).json({ title });
  } catch (error) {
    Logger.error('renaming a received chat failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
