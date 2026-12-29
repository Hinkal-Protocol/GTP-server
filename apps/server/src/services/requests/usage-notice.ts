import { CHECK_STAGE, CHECK_STATE, QUESTION_DECISION, REQUEST_STATUS, sleep } from '@gtp/shared';
import { trusted } from 'mongoose';
import { CANCEL_SETTLE_MS, CHECK_STALE_MS, USAGE_NOTICE_EVERY_MS } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import { peekBalance, releaseHold } from '@/services/usage/balances';
import { askedByFilter, canPayForCheck, canStartCheck } from '@/services/usage/spend';
import type { RequestDocument } from '@/types';
import { touched } from './activity';
import { checkStatusOf, isAnalyzing } from './check-state';
import { acceptedQuestions, checkNeedRequests, checkNeedsOf, isCommitted } from './invite';
import { sendUsageBackEmail, sendUsageBlockedEmail } from './notifications';

export const sendDueUsageNotice = async (requestId: string): Promise<void> => {
  try {
    const now = new Date();
    const liveCheck = {
      decision: QUESTION_DECISION.accepted,
      'check.state': CHECK_STATE.running,
      'check.aliveAt': { $gte: new Date(now.getTime() - CHECK_STALE_MS) },
    };
    const due = await RequestModel.findOneAndUpdate(
      { requestId, usageNoticeDue: true, questions: trusted({ $not: { $elemMatch: liveCheck } }) },
      { $set: { usageNoticeDue: false } },
      { new: true },
    ).lean<RequestDocument>();
    if (!due || acceptedQuestions(due).every((question) => question.artifact)) return;
    const found = await RequestModel.findOneAndUpdate(
      { requestId, usageNoticeAt: trusted({ $not: { $gte: new Date(now.getTime() - USAGE_NOTICE_EVERY_MS) } }) },
      { $set: { usageNoticeAt: now } },
      { new: true },
    ).lean<RequestDocument>();
    if (found) await sendUsageBlockedEmail(found);
  } catch (error) {
    Logger.error('sending the usage notice failed:', error);
  }
};

export const noteCheckBlockedForUsage = async (requestId: string): Promise<void> => {
  try {
    const now = new Date();
    await RequestModel.updateOne({ requestId, checkBlockedAt: null }, { $set: { checkBlockedAt: now, ...touched() } });
    await RequestModel.updateOne(
      { requestId, checkUnblockedAt: trusted({ $ne: null }) },
      { $set: { checkUnblockedAt: null, ...touched() } },
    );
    await RequestModel.updateOne({ requestId }, { $set: { usageNoticeDue: true } });
    await sendDueUsageNotice(requestId);
  } catch (error) {
    Logger.error('noting a check blocked for usage failed:', error);
  }
};

const markUnblocked = (requestId: string, at: Date): Promise<RequestDocument | null> =>
  RequestModel.findOneAndUpdate(
    { requestId, checkBlockedAt: trusted({ $ne: null }), checkUnblockedAt: null },
    { $set: { checkUnblockedAt: at, usageNoticeDue: false, ...touched() } },
    { new: true },
  )
    .lean<RequestDocument>()
    .exec();

export const noteUsageBack = async (payer: string): Promise<void> => {
  try {
    const now = new Date();
    const balance = await peekBalance(payer);
    if (!canStartCheck(balance, now)) return;
    const analyzing = {
      'check.state': CHECK_STATE.running,
      'check.stage': { $ne: CHECK_STAGE.proving },
      'check.aliveAt': { $gte: new Date(now.getTime() - CHECK_STALE_MS) },
    };
    const blocked = await checkNeedRequests({
      ...askedByFilter(payer),
      status: { $in: [REQUEST_STATUS.accepted, REQUEST_STATUS.running] },
      questions: { $not: { $elemMatch: analyzing } },
      checkBlockedAt: { $ne: null },
      checkUnblockedAt: null,
    });
    const runnable = blocked.filter((request) => canStartCheck(balance, now, checkNeedsOf(request)));
    await Promise.all(
      runnable.map(async ({ requestId }) => {
        const found = await markUnblocked(requestId, now);
        if (found) await sendUsageBackEmail(found);
      }),
    );
  } catch (error) {
    Logger.error('noting usage back failed:', error);
  }
};

// Cancelling all questions sends one cancel per question, so wait for the rest: there may be nothing left to check
const emailOnceCancelsSettle = async (requestId: string, unblockedAt: Date): Promise<void> => {
  await sleep(CANCEL_SETTLE_MS);
  const found = await RequestModel.findOne({ requestId, checkUnblockedAt: unblockedAt }).lean<RequestDocument>();
  if (!found || !isCommitted(found)) return;
  const needsRun = acceptedQuestions(found).some(
    (question) => !question.artifact && checkStatusOf(question)?.state !== CHECK_STATE.running,
  );
  if (needsRun) await sendUsageBackEmail(found);
};

export const noteQuestionCancelled = async (
  request: RequestDocument,
  questionId: string,
  payer: string | null,
): Promise<void> => {
  try {
    await releaseHold(questionId);
    const waiting = request.checkBlockedAt && !request.checkUnblockedAt && isCommitted(request);
    if (!payer || !waiting || request.questions.some(isAnalyzing)) return;
    const now = new Date();
    if (!canPayForCheck(await peekBalance(payer), now, checkNeedsOf(request))) return;
    if (!(await markUnblocked(request.requestId, now))) return;
    emailOnceCancelsSettle(request.requestId, now).catch((error: unknown) =>
      Logger.error('emailing after a cancelled question failed:', error),
    );
  } catch (error) {
    Logger.error('noting a cancelled question failed:', error);
  }
};
