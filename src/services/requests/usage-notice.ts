import { REQUEST_STATUS } from '@gtp/shared';
import { trusted } from 'mongoose';
import { USAGE_NOTICE_EVERY_MS } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import { peekBalance } from '@/services/usage/balances';
import { canStartCheck, isTeamPayer, teamIdOfPayer } from '@/services/usage/spend';
import type { RequestDocument } from '@/types';
import { touched } from './activity';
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
    if (!canStartCheck(await peekBalance(payer), now)) return;
    const asker = isTeamPayer(payer) ? { teamId: teamIdOfPayer(payer) } : { requesterEmail: payer, teamId: null };
    const blocked = await RequestModel.find(
      {
        ...asker,
        status: REQUEST_STATUS.accepted,
        checkBlockedAt: trusted({ $ne: null }),
        checkUnblockedAt: null,
      },
      { requestId: 1 },
    ).lean<Pick<RequestDocument, 'requestId'>[]>();
    await Promise.all(
      blocked.map(async ({ requestId }) => {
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
