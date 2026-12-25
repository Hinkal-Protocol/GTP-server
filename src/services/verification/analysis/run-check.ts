import type { HydratedDocument } from 'mongoose';
import { CHECK_DEPTH, CHECK_HEARTBEAT_MS, CHECK_STAGE, REQUEST_STATUS } from '@gtp/shared';
import { ASKER_OUTCOME, EVIDENCE_ERRORS, PROOF_ERRORS, REQUEST_ERRORS, USAGE_ERRORS, UTM_EVENT } from '@/constants';
import { answerResultUrl } from '@/functions/http';
import { Logger, tallyOf } from '@/functions/utils';
import type { AnalyzeResponse, CheckStage, EvidenceSourceId, SealedEvidence } from '@gtp/shared';
import { AccountModel, RequestModel } from '@/models';
import type { QuestionRecord, RequestDocument } from '@/types';
import { buildEvidence } from '../evidence/proven-evidence';
import { openSealed } from '../evidence/sealed-evidence';
import { isCommitted, isSettled } from '../../requests/invite';
import { touched } from '../../requests/activity';
import {
  markCheckAlive,
  markCheckFailed,
  markCheckStage,
  noteCheckNeed,
  releaseIfIdle,
} from '../../requests/check-state';
import { sendAskerEmail, sendCheckDoneEmail } from '../../requests/notifications';
import { askerOf } from '../../requests/team-access';
import { noteCheckBlockedForUsage, sendDueUsageNotice } from '../../requests/usage-notice';

import { recordUtmActivity } from '../../utm/utm';
import { saveMemo } from '../memory/memo';
import { priorFor } from '../memory/prior';
import { methodCardFor } from '../policy/method-cards';
import { analyze, buildArtifact, evidenceSummary } from './verify';
import { CheckHoldError } from '@/errors';
import { isAnswererOutOfUsage, isOutOfUsage, releaseCheckHold, renewCheckHold } from '@/services/usage/gemini-usage';

const runAnalysis = async (
  found: HydratedDocument<RequestDocument>,
  question: QuestionRecord,
  sealed: SealedEvidence,
  googleSub: string,
  unread: EvidenceSourceId[],
  reached: { stage: CheckStage | null },
): Promise<AnalyzeResponse> => {
  if (!isCommitted(found)) throw new Error(REQUEST_ERRORS.commitBeforeAnswer);
  const onStage = (stage: CheckStage) => {
    reached.stage = stage;
    return markCheckStage(found.requestId, question.questionId, stage);
  };

  await onStage(CHECK_STAGE.verifying);
  const store = await openSealed(sealed, {
    googleSub,
    requestId: found.requestId,
    questionId: question.questionId,
  });
  const evidence = await buildEvidence(store);
  const { meetings, transcripts, freePlan } = store.granola;
  const meetingItems = evidence.items.filter((item) => item.provider === 'granola');
  Logger.log(
    `[granola-debug] evidence question=${question.questionId} depth=${question.depth ?? CHECK_DEPTH.standard} meetings=${meetings.size} transcripts=${transcripts.size} freePlan=${freePlan} meetingItems=${meetingItems.length} recordedBySubject=${meetingItems.filter((item) => item.direction === 'authored').length} notAttended=${meetingItems.filter((item) => item.notAttended).length} subjectNames=${evidence.subjectNames.length} items=${tallyOf(evidence.items.map((item) => item.provider))} unread=${unread.join(',') || 'none'}`,
  );
  const prior = await priorFor(found, question);
  const checker = await AccountModel.findOne({ googleSub }, { displayName: 1 });

  const analysis = await analyze({
    requestId: found.requestId,
    subjectEmail: found.subjectEmail,
    items: evidence.items,
    ownEmails: evidence.ownEmails,
    subjectNames: evidence.subjectNames,
    accountName: checker?.displayName,
    predicate: question.predicate,
    sources: evidence.sources,
    asker: askerOf(found, question),
    prior,
    purpose: found.purpose ?? '',
    claims: question.document?.claims ?? [],
    shows: question.document?.shows ?? '',
    depth: question.depth,
    exclusions: question.exclusions ?? '',
    language: found.language ?? '',
    onStage,
  });

  Logger.log(
    `[analyze] items=${analysis.itemsAnalyzed} events=${analysis.events.length} fallback=${analysis.usedFallback}`,
  );

  const trulyUnread = unread.filter((source) => !evidence.withItems.includes(source));
  const artifact = buildArtifact(
    analysis,
    evidence.accounts,
    evidence.searched,
    trulyUnread,
    {
      depth: question.depth ?? CHECK_DEPTH.standard,
      exclusionsNote: question.exclusionsNote ?? '',
    },
    evidence.granolaHistoryDays,
  );

  const updated = await RequestModel.findOneAndUpdate(
    { requestId: found.requestId, 'questions.questionId': question.questionId },
    {
      $set: {
        'questions.$.artifact': artifact,
        'questions.$.check': null,
        // The sources the answerer's proofs came from, for admin usage
        'questions.$.connected': [...new Set(evidence.accounts.map((account) => account.source))],
        answerUnseen: true,
        answerSeenBy: [],
        ...touched(),
      },
    },
    { new: true },
  );
  saveMemo(found.requestId, question, analysis);
  if (updated)
    recordUtmActivity({ email: updated.requesterEmail, event: UTM_EVENT.answer, refId: question.questionId });
  if (updated && isSettled(updated)) {
    await RequestModel.updateOne({ requestId: found.requestId }, { $set: { status: REQUEST_STATUS.completed } });
    updated.status = REQUEST_STATUS.completed;
    Promise.all([
      updated.askerHiddenAt ? undefined : sendAskerEmail(updated, ASKER_OUTCOME.answered),
      updated.subjectHiddenAt ? undefined : sendCheckDoneEmail(updated),
    ]);
  } else {
    await releaseIfIdle(found.requestId);
  }

  return {
    artifact,
    status: updated?.status ?? found.status,
    proofUrl: answerResultUrl(found.requestId, question.questionId),
    method: methodCardFor(),
    summary: evidenceSummary(analysis),
  };
};

export const runCheck = async (
  found: HydratedDocument<RequestDocument>,
  question: QuestionRecord,
  sealed: SealedEvidence,
  googleSub: string,
  runId: string | null,
  unread: EvidenceSourceId[],
): Promise<AnalyzeResponse> => {
  // The analysis can outlast the tab that sent it, so it keeps the check alive itself.
  const alive = setInterval(() => {
    markCheckAlive(found.requestId, question.questionId, runId).catch(() => {});
    renewCheckHold().catch(() => {});
  }, CHECK_HEARTBEAT_MS);
  const reached: { stage: CheckStage | null } = { stage: null };
  try {
    return await runAnalysis(found, question, sealed, googleSub, unread, reached);
  } catch (error) {
    Logger.error(`check failed at ${reached.stage ?? 'start'}: ${error instanceof Error ? error.name : typeof error}`);
    const message = failureMessageOf(error);
    await markCheckFailed(found.requestId, question.questionId, message);
    if (error instanceof CheckHoldError) await noteCheckNeed(found.requestId, question.questionId, error.neededUsd);
    if (isOutOfUsage(error) && !isAnswererOutOfUsage(error)) await noteCheckBlockedForUsage(found.requestId);
    throw error;
  } finally {
    clearInterval(alive);
    await releaseCheckHold();
    await sendDueUsageNotice(found.requestId);
  }
};

// The failure is stored and shown to the person, so only GTP's own messages pass; other error text can quote their data.
const SHOWN_ERRORS = new Set<string>([
  ...Object.values(REQUEST_ERRORS),
  ...Object.values(EVIDENCE_ERRORS),
  ...Object.values(PROOF_ERRORS),
  USAGE_ERRORS.askerOutOfUsage,
  USAGE_ERRORS.answererOutOfUsage,
]);
const failureMessageOf = (error: unknown): string =>
  error instanceof Error && SHOWN_ERRORS.has(error.message) ? error.message : REQUEST_ERRORS.analysisFailed;

// Only GTP's own messages are logged, the same ones shown to the person, so no user data reaches the logs.
export const describeAnalysisError = (error: unknown): string => {
  const message = failureMessageOf(error);
  Logger.error(`analysis failed: ${message}`);
  return message;
};
