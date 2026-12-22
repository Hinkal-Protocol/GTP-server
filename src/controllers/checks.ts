import { randomUUID } from 'node:crypto';
import { Request, Response } from 'express';
import {
  AccountId,
  type AnalyzeInput,
  API_ERROR_CODES,
  CHECK_EXCLUSIONS_MAX_LENGTH,
  CHECK_STAGE,
  CHECK_STATE,
  type CheckPayerStatus,
  type CheckRun,
  type EvidenceSourceId,
  type ExclusionsNoteInput,
  type ExclusionsNoteResponse,
  HttpStatus,
  QUESTION_DECISION,
  type SealProofsInput,
  type SealProofsResponse,
} from '@gtp/shared';
import {
  ERROR_MESSAGES,
  EVIDENCE_ERRORS,
  INVITE_ERRORS,
  PROOF_MAX_PER_CHECK,
  REQUEST_ERRORS,
  USAGE_ERRORS,
} from '@/constants';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import {
  abortProving,
  checkChoiceFrom,
  checkStatusOf,
  markCheckAlive,
  markCheckFailed,
  markCheckRunning,
} from '@/services/requests/check-state';
import { isCommitted, isTerminal } from '@/services/requests/invite';
import { askerWording, findQuestion, findRequest, isSubjectOf } from '@/services/requests/requests';
import { noteCheckBlockedForUsage } from '@/services/requests/usage-notice';
import { peekBalance } from '@/services/usage/balances';
import { isOutOfUsage, outOfUsageReply } from '@/services/usage/gemini-usage';
import { askerPayerOf } from '@/services/usage/payer';
import { canStartCheck } from '@/services/usage/spend';
import { describeAnalysisError, runCheck } from '@/services/verification/analysis/run-check';
import { ingestProofs, newEvidenceStore } from '@/services/verification/evidence/proven-evidence';
import { openSealed, sealEvidence } from '@/services/verification/evidence/sealed-evidence';
import {
  exclusionsNoteFor,
  isSignedExclusionsNote,
  signExclusionsNote,
} from '@/services/verification/policy/exclusions-note';
import type { AccountDocument, QuestionRecord, RequestDoc } from '@/types';

// A check can only run for the person it asks about, once they marked every question and accepted this one.
// Sends the reason and returns false when the question is not ready to be checked.
export const isCheckable = async (
  found: NonNullable<RequestDoc>,
  question: QuestionRecord,
  session: AccountDocument,
  res: Response,
) => {
  if (!isSubjectOf(session, found)) {
    res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    return false;
  }
  if (found.subjectGoogleSub && found.subjectGoogleSub !== session.googleSub) {
    res.status(HttpStatus.Forbidden).json({ error: INVITE_ERRORS.wrongAccount });
    return false;
  }
  // Before the terminal check: cancelling the last open question completes the request.
  if (question.decision === QUESTION_DECISION.cancelled) {
    res
      .status(HttpStatus.Conflict)
      .json({ error: REQUEST_ERRORS.questionCancelled, code: API_ERROR_CODES.questionCancelled });
    return false;
  }
  if (isTerminal(found) || question.artifact) {
    res.status(HttpStatus.Conflict).json({ error: ERROR_MESSAGES.alreadyAnswered });
    return false;
  }
  if (!isCommitted(found)) {
    res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.commitBeforeAnswer });
    return false;
  }
  if (question.decision !== QUESTION_DECISION.accepted) {
    res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.questionNotAccepted });
    return false;
  }
  return true;
};

// The question and the signed-in subject, when a check can start now; otherwise sends the reason and gives null.
const checkTarget = async (req: Request, res: Response) => {
  const found = await findRequest(req.params.requestId);
  const question = found && findQuestion(found, req.params.questionId);
  if (!found) {
    res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    return null;
  }
  if (!question) {
    res.status(HttpStatus.NotFound).json({ error: REQUEST_ERRORS.questionNotFound });
    return null;
  }

  const session = await requireSession(req, res);
  if (!session || !(await isCheckable(found, question, session, res))) return null;

  // Only the tab that began this run may go on with it (a closing tab sends its runId in the URL).
  const sent = ((req.body ?? {}) as Partial<CheckRun>).runId;
  const runId =
    (typeof sent === 'string' ? sent : undefined) ??
    (typeof req.query.runId === 'string' ? req.query.runId : undefined);
  if (checkStatusOf(question)?.state === CHECK_STATE.running && (!runId || runId !== question.check?.runId)) {
    res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.checkAlreadyRunning });
    return null;
  }
  return { found, question, session, runId: runId ?? null };
};

// Marks the check running before the browser starts proving, so every open tab shows it and none starts it again.
export const beginCheck = async (req: Request, res: Response) => {
  try {
    const target = await checkTarget(req, res);
    if (!target) return undefined;
    const runId = randomUUID();
    // Another tab began this check a moment earlier.
    const choice = checkChoiceFrom(req.body);
    const { requestId } = target.found;
    if (
      (choice.exclusions || choice.exclusionsNote) &&
      !isSignedExclusionsNote(
        { googleSub: target.session.googleSub, requestId },
        choice.exclusions,
        choice.exclusionsNote,
        choice.exclusionsNoteSignature,
      )
    ) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.exclusionsNoteMissing });
    }
    if (!(await markCheckRunning(requestId, target.question.questionId, runId, CHECK_STAGE.proving, choice))) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.checkAlreadyRunning });
    }
    return res.status(HttpStatus.Ok).json({ runId } satisfies CheckRun);
  } catch {
    Logger.error('beginning a check failed');
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const subjectRequest = async (req: Request, res: Response) => {
  const found = await findRequest(req.params.requestId);
  if (!found) {
    res.status(HttpStatus.NotFound).json({ error: ERROR_MESSAGES.requestNotFound });
    return null;
  }
  const session = await requireSession(req, res);
  if (!session) return null;
  if (!isSubjectOf(session, found)) {
    res.status(HttpStatus.Forbidden).json({ error: ERROR_MESSAGES.addressedToSomeoneElse });
    return null;
  }
  if (found.subjectGoogleSub && found.subjectGoogleSub !== session.googleSub) {
    res.status(HttpStatus.Forbidden).json({ error: INVITE_ERRORS.wrongAccount });
    return null;
  }
  return { found, session };
};

export const noteExclusions = async (req: Request, res: Response) => {
  try {
    const target = await subjectRequest(req, res);
    if (!target) return undefined;
    const { found, session } = target;
    const open = found.questions.some(
      (question) => question.decision !== QUESTION_DECISION.cancelled && !question.artifact,
    );
    if (isTerminal(found) || !open) {
      return res.status(HttpStatus.Conflict).json({ error: ERROR_MESSAGES.alreadyAnswered });
    }
    const { exclusions } = (req.body ?? {}) as Partial<ExclusionsNoteInput>;
    const text = typeof exclusions === 'string' ? exclusions.trim() : '';
    if (!text || text.length > CHECK_EXCLUSIONS_MAX_LENGTH) {
      return res.status(HttpStatus.BadRequest).json({ error: REQUEST_ERRORS.exclusionsInvalid });
    }
    const { clear, everything, note } = await exclusionsNoteFor(
      text,
      found.questions.map(askerWording),
      found.language,
    );
    if (everything) {
      return res
        .status(HttpStatus.BadRequest)
        .json({ error: REQUEST_ERRORS.exclusionsEverything, code: API_ERROR_CODES.exclusionsEverything });
    }
    if (!clear) {
      return res
        .status(HttpStatus.BadRequest)
        .json({ error: REQUEST_ERRORS.exclusionsUnclear, code: API_ERROR_CODES.exclusionsUnclear });
    }
    if (!note) return res.status(HttpStatus.ServerError).json({ error: REQUEST_ERRORS.exclusionsNoteFailed });
    const signature = signExclusionsNote({ googleSub: session.googleSub, requestId: found.requestId }, text, note);
    return res.status(HttpStatus.Ok).json({ note, signature } satisfies ExclusionsNoteResponse);
  } catch {
    Logger.error('writing the exclusions note failed');
    return res.status(HttpStatus.ServerError).json({ error: REQUEST_ERRORS.exclusionsNoteFailed });
  }
};

const canAskerPay = async (found: NonNullable<RequestDoc>): Promise<boolean> => {
  const asker = askerPayerOf(found);
  return asker !== null && canStartCheck(await peekBalance(asker), new Date());
};

export const getCheckPayer = async (req: Request, res: Response) => {
  try {
    const target = await subjectRequest(req, res);
    if (!target) return undefined;
    const { found } = target;
    return res.status(HttpStatus.Ok).json({ askerCanPay: await canAskerPay(found) } satisfies CheckPayerStatus);
  } catch {
    Logger.error('reading who can pay for a check failed');
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const askForUsage = async (req: Request, res: Response) => {
  try {
    const target = await subjectRequest(req, res);
    if (!target) return undefined;
    const { found } = target;
    if (isTerminal(found)) return res.status(HttpStatus.Conflict).json({ error: ERROR_MESSAGES.alreadyAnswered });
    if (!isCommitted(found)) {
      return res.status(HttpStatus.Conflict).json({ error: REQUEST_ERRORS.commitBeforeAnswer });
    }
    if (await canAskerPay(found)) return res.status(HttpStatus.Conflict).json({ error: USAGE_ERRORS.askerHasUsage });
    await noteCheckBlockedForUsage(found.requestId);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch {
    Logger.error('asking the asker for usage failed');
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

// The browser stopped before sending its proofs; frees the question so it can be checked again.
export const abortCheck = async (req: Request, res: Response) => {
  try {
    const target = await checkTarget(req, res);
    if (!target) return undefined;
    const { found, question, runId } = target;
    if (runId) await abortProving(found.requestId, question.questionId, runId);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch {
    Logger.error('aborting a check failed');
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

// The browser's heartbeat while it works on a check, so a long check is never taken for a stopped one.
export const keepCheckAlive = async (req: Request, res: Response) => {
  try {
    const target = await checkTarget(req, res);
    if (!target) return undefined;
    await markCheckAlive(target.found.requestId, target.question.questionId, target.runId);
    return res.status(HttpStatus.Ok).json({ ok: true });
  } catch {
    Logger.error('keeping a check alive failed');
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const KNOWN_SOURCES = new Set<string>(Object.values(AccountId));
const unreadSources = (unread: unknown): EvidenceSourceId[] =>
  Array.isArray(unread)
    ? [...new Set(unread.filter((source): source is EvidenceSourceId => KNOWN_SOURCES.has(source)))]
    : [];

export const startCheck = async (req: Request, res: Response) => {
  try {
    const target = await checkTarget(req, res);
    if (!target) return undefined;
    const { found, question, session, runId } = target;

    // The evidence was verified and sealed chunk by chunk before; the seal is checked inside the check itself.
    const { sealed, unread } = (req.body ?? {}) as Partial<AnalyzeInput>;
    if (!sealed) return res.status(HttpStatus.BadRequest).json({ error: EVIDENCE_ERRORS.nothingProven });

    if (!(await markCheckRunning(found.requestId, question.questionId, runId))) {
      return res
        .status(HttpStatus.Conflict)
        .json({ error: REQUEST_ERRORS.questionCancelled, code: API_ERROR_CODES.questionCancelled });
    }
    const result = await runCheck(found, question, sealed, session.googleSub, runId, unreadSources(unread));
    return res.status(HttpStatus.Ok).json(result);
  } catch (error) {
    Logger.error('analysis start failed');
    if (isOutOfUsage(error)) return res.status(HttpStatus.PaymentRequired).json(outOfUsageReply(error));
    return res.status(HttpStatus.BadGateway).json({ error: describeAnalysisError(error) });
  }
};

// Proofs are too large to send in one request, so they come in chunks. Each chunk is verified and read here, and the
// evidence so far goes back to the browser sealed. Nothing is kept on the server.
export const sealProofs = async (req: Request, res: Response) => {
  try {
    const target = await checkTarget(req, res);
    if (!target) return undefined;
    const { found, question, session } = target;

    const { proofs, sealed } = (req.body ?? {}) as Partial<SealProofsInput>;
    if (!Array.isArray(proofs) || proofs.length === 0) {
      return res.status(HttpStatus.BadRequest).json({ error: EVIDENCE_ERRORS.nothingProven });
    }

    const binding = { googleSub: session.googleSub, requestId: found.requestId, questionId: question.questionId };
    try {
      const store = sealed ? await openSealed(sealed, binding) : newEvidenceStore();
      if (store.seen.size + proofs.length > PROOF_MAX_PER_CHECK) {
        return res.status(HttpStatus.BadRequest).json({ error: ERROR_MESSAGES.unexpected });
      }
      ingestProofs(store, proofs, session.googleSub);
      return res
        .status(HttpStatus.Ok)
        .json({ sealed: await sealEvidence(store, binding) } satisfies SealProofsResponse);
    } catch (error) {
      const message = describeAnalysisError(error);
      await markCheckFailed(found.requestId, question.questionId, message);
      return res.status(HttpStatus.BadGateway).json({ error: message });
    }
  } catch {
    Logger.error('sealing proofs failed');
    return res.status(HttpStatus.BadGateway).json({ error: ERROR_MESSAGES.unexpected });
  }
};
