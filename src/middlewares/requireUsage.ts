import { API_ERROR_CODES, HttpStatus } from '@gtp/shared';
import type { NextFunction, Request, Response } from 'express';
import { CHECK_RESERVE_USD, TEAM_ERRORS, USAGE_ERRORS } from '@/constants';
import { Logger } from '@/functions/utils';
import { noteCheckBlockedForUsage } from '@/services/requests/usage-notice';
import { peekBalance } from '@/services/usage/balances';
import { payerOf } from '@/services/usage/payer';
import { heldUsd, isIpPayer, isTeamPayer, liveHolds, planUsable, remainingUsd } from '@/services/usage/spend';

interface Blocked {
  payer: string;
  planEnded: boolean;
}

const blockedPayer = async (req: Request, reserve: number, countHolds = false): Promise<Blocked | null> => {
  try {
    const payer = await payerOf(req);
    const balance = await peekBalance(payer);
    const now = new Date();
    const planEnded = isTeamPayer(payer) && !planUsable(balance, now);
    const left = remainingUsd(balance, now) - (countHolds ? heldUsd(liveHolds(balance, now)) : 0);
    return !planEnded && left > reserve ? null : { payer, planEnded };
  } catch (error) {
    Logger.error('checking usage failed:', error);
    return null;
  }
};

export const rejectWithoutUsage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const blocked = await blockedPayer(req, 0);
  if (!blocked) {
    next();
    return;
  }
  if (blocked.planEnded) {
    res.status(HttpStatus.PaymentRequired).json({ error: TEAM_ERRORS.planEnded, code: API_ERROR_CODES.teamPlanEnded });
    return;
  }
  const anonymous = isIpPayer(blocked.payer);
  res.status(HttpStatus.PaymentRequired).json({
    error: anonymous ? USAGE_ERRORS.ipLimit : USAGE_ERRORS.exhausted,
    code: anonymous ? API_ERROR_CODES.ipUsageLimit : API_ERROR_CODES.usageExhausted,
  });
};

export const rejectCheckWithoutUsage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const blocked = await blockedPayer(req, CHECK_RESERVE_USD, true);
  if (!blocked) {
    next();
    return;
  }
  await noteCheckBlockedForUsage(String(req.params.requestId));
  res
    .status(HttpStatus.PaymentRequired)
    .json({ error: USAGE_ERRORS.askerOutOfUsage, code: API_ERROR_CODES.askerOutOfUsage });
};
