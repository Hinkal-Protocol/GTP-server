import { API_ERROR_CODES, CHECK_PAYER, type CheckPayer, HttpStatus } from '@gtp/shared';
import type { NextFunction, Request, Response } from 'express';
import { ERROR_MESSAGES, TEAM_ERRORS, USAGE_ERRORS } from '@/constants';
import { Logger } from '@/functions/utils';
import { RequestModel } from '@/models';
import { startScheduledPlan } from '@/services/billing/switch';
import { checkChoiceFrom } from '@/services/requests/check-state';
import { checkNeedRequests, checkNeedsOf } from '@/services/requests/invite';
import { isSubjectOf } from '@/services/requests/requests';
import { noteCheckBlockedForUsage } from '@/services/requests/usage-notice';
import { liveTeam, membershipOf } from '@/services/teams/teams';
import { peekBalance } from '@/services/usage/balances';
import { answererPays, chargeAnswerer, scopedPayerOf } from '@/services/usage/gemini-usage';
import {
  canStartCheck,
  checkNeedUsd,
  isIpPayer,
  isTeamPayer,
  planUsable,
  remainingUsd,
  teamPayer,
} from '@/services/usage/spend';
import type { AccountDocument } from '@/types';
import { sessionFromRequest } from './requireSession';

interface Blocked {
  payer: string;
  planEnded: boolean;
}

const blockOf = async (payer: string): Promise<Blocked | null> => {
  const balance = await peekBalance(payer);
  const now = new Date();
  const planEnded = isTeamPayer(payer) && !planUsable(balance, now);
  return !planEnded && remainingUsd(balance, now) > 0 ? null : { payer, planEnded };
};

const blockedPayer = async (req: Request): Promise<Blocked | null> => {
  try {
    const payer = await scopedPayerOf(req);
    const blocked = await blockOf(payer);
    if (!blocked || blocked.planEnded || !(await startScheduledPlan(payer))) return blocked;
    return await blockOf(payer);
  } catch (error) {
    Logger.error('checking usage failed:', error);
    return null;
  }
};

export const rejectWithoutUsage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const blocked = await blockedPayer(req);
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

const blockedCheckPayer = async (req: Request): Promise<string | null> => {
  try {
    const payer = await scopedPayerOf(req);
    const [found] = await checkNeedRequests({ requestId: String(req.params.requestId) });
    const needs = found ? checkNeedsOf(found) : [];
    const balance = await peekBalance(payer);
    if (canStartCheck(balance, new Date(), needs)) return null;
    const started = await startScheduledPlan(payer, checkNeedUsd(balance, new Date(), needs));
    return started && canStartCheck(await peekBalance(payer), new Date(), needs) ? null : payer;
  } catch (error) {
    Logger.error('checking usage for a check failed:', error);
    return null;
  }
};

export const rejectCheckWithoutUsage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const blocked = await blockedCheckPayer(req);
  if (!blocked) {
    next();
    return;
  }
  if (answererPays() && isTeamPayer(blocked)) {
    res
      .status(HttpStatus.PaymentRequired)
      .json({ error: USAGE_ERRORS.answererTeamOutOfUsage, code: API_ERROR_CODES.answererTeamOutOfUsage });
    return;
  }
  if (answererPays()) {
    res
      .status(HttpStatus.PaymentRequired)
      .json({ error: USAGE_ERRORS.answererOutOfUsage, code: API_ERROR_CODES.answererOutOfUsage });
    return;
  }
  await noteCheckBlockedForUsage(String(req.params.requestId));
  res
    .status(HttpStatus.PaymentRequired)
    .json({ error: USAGE_ERRORS.askerOutOfUsage, code: API_ERROR_CODES.askerOutOfUsage });
};

export const answererPayerOf = async (
  session: Pick<AccountDocument, 'email' | 'googleSub'>,
  paidBy: CheckPayer,
  askerTeamId: string | null,
): Promise<string | null> => {
  if (paidBy !== CHECK_PAYER.team) return session.email.toLowerCase();
  const member = await membershipOf(session);
  const team = member && member.teamId !== askerTeamId ? await liveTeam(member.teamId) : null;
  return team ? teamPayer(team.teamId) : null;
};

const chargeAnswererWhen = async (
  req: Request,
  payerOf: (questionPaidBy: CheckPayer | null) => CheckPayer,
): Promise<boolean> => {
  const session = await sessionFromRequest(req);
  if (!session) return true;
  const found = await RequestModel.findOne(
    { requestId: String(req.params.requestId) },
    { subjectEmail: 1, subjectGoogleSub: 1, teamId: 1, 'questions.questionId': 1, 'questions.paidBy': 1 },
  ).lean();
  if (!found || !isSubjectOf(session, found)) return true;
  const { questionId } = req.params;
  const question = questionId ? found.questions.find((entry) => entry.questionId === String(questionId)) : undefined;
  const paidBy = payerOf(question?.paidBy ?? null);
  if (paidBy === CHECK_PAYER.asker) return true;
  const payer = await answererPayerOf(session, paidBy, found.teamId ?? null);
  if (!payer) return false;
  chargeAnswerer(payer);
  return true;
};

const refuseTeamPayer = (res: Response): void => {
  res.status(HttpStatus.Forbidden).json({ error: TEAM_ERRORS.notMember, code: API_ERROR_CODES.notTeamMember });
};

export const takeCheckPayerChoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { paidBy } = checkChoiceFrom(req.body);
    if (paidBy !== CHECK_PAYER.asker && !(await chargeAnswererWhen(req, () => paidBy))) {
      refuseTeamPayer(res);
      return;
    }
  } catch (error) {
    Logger.error('choosing who pays for a check failed:', error);
    res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
    return;
  }
  next();
};

export const keepCheckPayer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!(await chargeAnswererWhen(req, (paidBy) => paidBy ?? CHECK_PAYER.asker))) {
      refuseTeamPayer(res);
      return;
    }
  } catch (error) {
    Logger.error('finding who pays for a check failed:', error);
    res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
    return;
  }
  next();
};
