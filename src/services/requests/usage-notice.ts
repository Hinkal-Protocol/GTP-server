import { CHECK_STAGE, CHECK_STATE, QUESTION_DECISION, REQUEST_STATUS } from '@gtp/shared';
import { trusted } from 'mongoose';
import { CHECK_STALE_MS, USAGE_NOTICE_EVERY_MS } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import { peekBalance } from '@/services/usage/balances';
import { askedByFilter, canStartCheck } from '@/services/usage/spend';
import type { RequestDocument } from '@/types';
import { touched } from './activity';
import { acceptedQuestions, checkNeedRequests, checkNeedsOf } from './invite';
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
        const found = await RequestModel.findOneAndUpdate(
          { requestId, checkUnblockedAt: null },
          { $set: { checkUnblockedAt: now, ...touched() } },
          { new: true },
        ).lean<RequestDocument>();
        if (found) await sendUsageBackEmail(found);
      }),
    );
  } catch (error) {
    Logger.error('noting usage back failed:', error);
  }
};
