import { REQUEST_STATUS } from '@gtp/shared';
import { trusted } from 'mongoose';
import { USAGE_NOTICE_EVERY_MS } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import { peekBalance } from '@/services/usage/balances';
import { canStartCheck, isTeamPayer, teamIdOfPayer } from '@/services/usage/spend';
import type { RequestDocument } from '@/types';
import { touched } from './activity';
import { checkNeedRequests, checkNeedsOf } from './invite';
import { sendUsageBackEmail, sendUsageBlockedEmail } from './notifications';

export const noteCheckBlockedForUsage = async (requestId: string): Promise<void> => {
  try {
    const now = new Date();
    await RequestModel.updateOne({ requestId, checkBlockedAt: null }, { $set: { checkBlockedAt: now, ...touched() } });
    await RequestModel.updateOne(
      { requestId, checkUnblockedAt: trusted({ $ne: null }) },
      { $set: { checkUnblockedAt: null, ...touched() } },
    );
    const found = await RequestModel.findOneAndUpdate(
      { requestId, usageNoticeAt: trusted({ $not: { $gte: new Date(now.getTime() - USAGE_NOTICE_EVERY_MS) } }) },
      { $set: { usageNoticeAt: now } },
      { new: true },
    ).lean<RequestDocument>();
    if (found) await sendUsageBlockedEmail(found);
  } catch (error) {
    Logger.error('noting a check blocked for usage failed:', error);
  }
};

export const noteUsageBack = async (payer: string): Promise<void> => {
  try {
    const now = new Date();
    const balance = await peekBalance(payer);
    if (!canStartCheck(balance, now)) return;
    const asker = isTeamPayer(payer)
      ? { teamId: teamIdOfPayer(payer) }
      : { requesterEmail: payer.toLowerCase(), teamId: null };
    const blocked = await checkNeedRequests({
      ...asker,
      status: REQUEST_STATUS.accepted,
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
