import { trusted } from 'mongoose';
import { USAGE_NOTICE_EVERY_MS } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import type { RequestDocument } from '@/types';
import { touched } from './activity';
import { sendUsageBlockedEmail } from './notifications';

export const noteCheckBlockedForUsage = async (requestId: string): Promise<void> => {
  try {
    const now = new Date();
    await RequestModel.updateOne({ requestId, checkBlockedAt: null }, { $set: { checkBlockedAt: now, ...touched() } });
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
