import {
  API_ERROR_CODES,
  CARD_LOCK_NOTES,
  EMAIL_PATTERN,
  HttpStatus,
  PAY_AS_YOU_GO,
  paygDefaultLimit,
  paygLimitProblem,
  type PlanSwitchRequest,
  type PlanSwitchResult,
  type PortalRequest,
} from '@gtp/shared';
import type { Request, Response } from 'express';
import { BILLING_ERRORS, ERROR_MESSAGES, STRIPE_WEBHOOK_SECRET, TEAM_ERRORS, USAGE_GIFT_MAX_USD } from '@/constants';
import { Logger } from '@/functions/utils';
import { requireSession } from '@/middlewares/requireSession';
import { portalUrlFor, startCheckout, startPaygCheckout } from '@/services/billing/checkout';
import { cardLockOf, removeCards } from '@/services/billing/cards';
import { billingDetailsFor } from '@/services/billing/details';
import { fulfillCheckoutSession, handleStripeEvent } from '@/services/billing/fulfill';
import { giftUsage } from '@/services/billing/grants';
import { unpaidPaygBill } from '@/services/billing/invoices';
import { ownsTeamPayer, type Payer, paygPayerOf, portalPayerOf, teamPayerFor } from '@/services/billing/payers';
import { paygLimitOf, turnOffPayg, turnOnPayg } from '@/services/billing/payg';
import { cancelPlan, resumePlan } from '@/services/billing/plan';
import { isCheckoutKind, isPaidPlan } from '@/services/billing/prices';
import { stripe } from '@/services/billing/stripe';
import { canSwitchPlan, claimPlanSwitch, planSwitchOf, releasePlanSwitch, switchPlan } from '@/services/billing/switch';
import { canPay, listBillingTesters, setBillingTester } from '@/services/billing/testers';
import { checkNeedRequests, openCheckNeedsOf } from '@/services/requests/invite';
import { peekBalance } from '@/services/usage/balances';
import { callerPayerOf } from '@/services/usage/payer';
import { askedByFilter, isTeamPayer, planUsable, teamIdOfPayer, usageSummaryOf } from '@/services/usage/spend';

export const getUsage = async (req: Request, res: Response) => {
  try {
    const payer = await callerPayerOf(req);
    const { requestId } = req.query;
    const [found] =
      typeof requestId === 'string' ? await checkNeedRequests({ requestId, ...askedByFilter(payer) }) : [];
    const needs = found ? openCheckNeedsOf(found) : [];
    return res.status(HttpStatus.Ok).json(usageSummaryOf(await peekBalance(payer), new Date(), needs));
  } catch (error) {
    Logger.error('loading usage failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

const rejectUnpaidPayg = async (res: Response, customerId: string | null) => {
  const unpaid = customerId ? await unpaidPaygBill(customerId) : null;
  if (!unpaid) return null;
  return res.status(HttpStatus.Conflict).json({
    error: BILLING_ERRORS.paygUnpaid,
    code: API_ERROR_CODES.paygUnpaid,
    url: unpaid.hosted_invoice_url ?? null,
  });
};

const createPaygCheckout = async (req: Request, res: Response, email: string) => {
  const balance = await peekBalance(email);
  const { payg } = usageSummaryOf(balance, new Date());
  const asked = req.body?.limitUsd;
  const limit = asked === undefined ? paygDefaultLimit(payg) : paygLimitOf(asked);
  if (limit === null) return res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.paygLimit });
  if (balance.paygSubscriptionId) return res.status(HttpStatus.Conflict).json({ error: BILLING_ERRORS.paygOn });
  const problem = paygLimitProblem(limit, payg);
  if (problem) return res.status(HttpStatus.BadRequest).json({ error: problem });
  const rejected = await rejectUnpaidPayg(res, balance.stripeCustomerId);
  if (rejected) return rejected;
  return res.status(HttpStatus.Ok).json({ clientSecret: await startPaygCheckout(email, limit) });
};

export const createCheckout = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  const { kind } = req.body ?? {};
  if (!isCheckoutKind(kind)) return res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.unknownKind });
  try {
    if (!(await canPay(session.email))) {
      return res.status(HttpStatus.Forbidden).json({ error: BILLING_ERRORS.testersOnly });
    }
    if (kind === PAY_AS_YOU_GO) return await createPaygCheckout(req, res, session.email);
    const chosen: Payer = kind === 'team' ? await teamPayerFor(session) : { payer: session.email };
    if ('error' in chosen) return res.status(HttpStatus.Conflict).json({ error: chosen.error });
    const balance = await peekBalance(chosen.payer);
    if (balance.subscriptionId) {
      return res
        .status(HttpStatus.Conflict)
        .json({ error: BILLING_ERRORS.alreadySubscribed, code: API_ERROR_CODES.alreadySubscribed });
    }
    return res.status(HttpStatus.Ok).json({ clientSecret: await startCheckout(chosen.payer, session.email, kind) });
  } catch (error) {
    Logger.error('starting checkout failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

export const getCheckoutResult = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  try {
    const checkout = await stripe.checkout.sessions.retrieve(String(req.params.sessionId));
    const { payer = '', kind } = checkout.metadata ?? {};
    const mine = payer === session.email || (await ownsTeamPayer(payer, session));
    if (!mine || !isCheckoutKind(kind)) {
      return res.status(HttpStatus.NotFound).json({ error: BILLING_ERRORS.sessionNotFound });
    }
    await fulfillCheckoutSession(checkout);
    const teamId = isTeamPayer(payer) ? teamIdOfPayer(payer) : null;
    return res.status(HttpStatus.Ok).json({ status: checkout.status ?? '', kind, teamId });
  } catch (error) {
    Logger.error('loading checkout failed:', error);
    return res.status(HttpStatus.NotFound).json({ error: BILLING_ERRORS.sessionNotFound });
  }
};

export const openPortal = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  const { team, card, fromSettings } = (req.body ?? {}) as Partial<PortalRequest>;
  try {
    if (!(await canPay(session.email))) {
      return res.status(HttpStatus.Forbidden).json({ error: BILLING_ERRORS.testersOnly });
    }
    const chosen = await portalPayerOf(session, team === true);
    if ('error' in chosen) return res.status(HttpStatus.Forbidden).json({ error: chosen.error });
    const url = await portalUrlFor(chosen.payer, card === true, fromSettings === true);
    if (!url) return res.status(HttpStatus.Conflict).json({ error: BILLING_ERRORS.noCustomer });
    return res.status(HttpStatus.Ok).json({ url });
  } catch (error) {
    Logger.error('opening the billing portal failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

const switchTargetOf = async (req: Request, res: Response, plan: unknown) => {
  const session = await requireSession(req, res);
  if (!session) return null;
  if (!isPaidPlan(plan)) {
    res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.unknownKind });
    return null;
  }
  if (!canSwitchPlan(session.email, plan)) {
    res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.teamPlanSwitch });
    return null;
  }
  const balance = await peekBalance(session.email);
  const found = planSwitchOf(balance, plan, new Date());
  if ('error' in found) {
    res.status(HttpStatus.Conflict).json({ error: found.error });
    return null;
  }
  return { payer: session.email, plan, quote: found.quote };
};

export const getPlanSwitch = async (req: Request, res: Response) => {
  try {
    const target = await switchTargetOf(req, res, req.query.plan);
    if (!target) return undefined;
    return res.status(HttpStatus.Ok).json(target.quote);
  } catch (error) {
    Logger.error('quoting a plan switch failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

export const postPlanSwitch = async (req: Request, res: Response) => {
  try {
    const { plan, chargeUsd } = (req.body ?? {}) as Partial<PlanSwitchRequest>;
    const target = await switchTargetOf(req, res, plan);
    if (!target) return undefined;
    if (!(await canPay(target.payer))) {
      return res.status(HttpStatus.Forbidden).json({ error: BILLING_ERRORS.testersOnly });
    }
    const claim = await claimPlanSwitch(target.payer);
    if (!claim) return res.status(HttpStatus.Conflict).json({ error: BILLING_ERRORS.switchInProgress });
    try {
      const confirmedUsd = typeof chargeUsd === 'number' ? chargeUsd : 0;
      const moved = await switchPlan(target.payer, target.plan, confirmedUsd);
      if ('error' in moved) return res.status(HttpStatus.Conflict).json({ error: moved.error, code: moved.code });
      return res.status(HttpStatus.Ok).json({ payUrl: moved.payUrl } satisfies PlanSwitchResult);
    } finally {
      await releasePlanSwitch(target.payer, claim);
    }
  } catch (error) {
    Logger.error('switching plans failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

export const getBillingDetails = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  try {
    return res.status(HttpStatus.Ok).json(await billingDetailsFor(session.email));
  } catch (error) {
    Logger.error('loading billing details failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.detailsUnavailable });
  }
};

export const deleteBillingCard = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  try {
    const { stripeCustomerId } = await peekBalance(session.email);
    if (!stripeCustomerId) return res.status(HttpStatus.Conflict).json({ error: BILLING_ERRORS.noCard });
    const { cardLock } = await cardLockOf(stripeCustomerId);
    if (cardLock) return res.status(HttpStatus.Conflict).json({ error: CARD_LOCK_NOTES[cardLock] });
    await removeCards(stripeCustomerId);
    return res.status(HttpStatus.Ok).json(await billingDetailsFor(session.email));
  } catch (error) {
    Logger.error('removing the card failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

export const deletePlan = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  try {
    const chosen = await portalPayerOf(session, req.query.team === 'true');
    if ('error' in chosen) return res.status(HttpStatus.Forbidden).json({ error: chosen.error });
    if (!(await cancelPlan(chosen.payer))) {
      return res.status(HttpStatus.Conflict).json({ error: BILLING_ERRORS.noPlan });
    }
    return res.status(HttpStatus.Ok).json(usageSummaryOf(await peekBalance(chosen.payer), new Date()));
  } catch (error) {
    Logger.error('cancelling the plan failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

export const postPlanResume = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  try {
    if (!(await canPay(session.email))) {
      return res.status(HttpStatus.Forbidden).json({ error: BILLING_ERRORS.testersOnly });
    }
    const chosen = await portalPayerOf(session, req.query.team === 'true');
    if ('error' in chosen) return res.status(HttpStatus.Forbidden).json({ error: chosen.error });
    if (!(await resumePlan(chosen.payer))) {
      return res.status(HttpStatus.Conflict).json({ error: BILLING_ERRORS.planNotResumable });
    }
    return res.status(HttpStatus.Ok).json(usageSummaryOf(await peekBalance(chosen.payer), new Date()));
  } catch (error) {
    Logger.error('resuming the plan failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

export const putPayAsYouGo = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  const limit = paygLimitOf(req.body?.limitUsd);
  if (limit === null) return res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.paygLimit });
  try {
    if (!(await canPay(session.email))) {
      return res.status(HttpStatus.Forbidden).json({ error: BILLING_ERRORS.testersOnly });
    }
    const chosen = await paygPayerOf(req, session);
    if ('error' in chosen) return res.status(HttpStatus.Forbidden).json({ error: chosen.error });
    const { payer } = chosen;
    const team = isTeamPayer(payer);
    const balance = await peekBalance(payer);
    const now = new Date();
    if (team && !planUsable(balance, now)) {
      return res.status(HttpStatus.Conflict).json({ error: TEAM_ERRORS.planEnded });
    }
    const { payg } = usageSummaryOf(balance, now);
    const problem = paygLimitProblem(limit, payg);
    if (problem) return res.status(HttpStatus.BadRequest).json({ error: problem });
    const billChecked = !balance.paygSubscriptionId || payg?.overdue;
    const rejected = billChecked ? await rejectUnpaidPayg(res, balance.stripeCustomerId) : null;
    if (rejected) return rejected;
    if (!(await turnOnPayg(payer, limit))) {
      if (team) return res.status(HttpStatus.Conflict).json({ error: BILLING_ERRORS.teamPaygCardNeeded });
      return res
        .status(HttpStatus.Conflict)
        .json({ error: BILLING_ERRORS.paygCardNeeded, code: API_ERROR_CODES.paygCardNeeded });
    }
    return res.status(HttpStatus.Ok).json(usageSummaryOf(await peekBalance(payer), new Date()));
  } catch (error) {
    Logger.error('turning on pay as you go failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

export const deletePayAsYouGo = async (req: Request, res: Response) => {
  const session = await requireSession(req, res);
  if (!session) return undefined;
  try {
    const chosen = await paygPayerOf(req, session);
    if ('error' in chosen) return res.status(HttpStatus.Forbidden).json({ error: chosen.error });
    if (!(await turnOffPayg(chosen.payer))) {
      return res.status(HttpStatus.Conflict).json({ error: BILLING_ERRORS.paygOff });
    }
    return res.status(HttpStatus.Ok).json(usageSummaryOf(await peekBalance(chosen.payer), new Date()));
  } catch (error) {
    Logger.error('turning off pay as you go failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: BILLING_ERRORS.paymentsUnavailable });
  }
};

export const stripeWebhook = async (req: Request, res: Response) => {
  const event = (() => {
    try {
      return stripe.webhooks.constructEvent(req.body, req.get('stripe-signature') ?? '', STRIPE_WEBHOOK_SECRET);
    } catch {
      return null;
    }
  })();
  if (!event) return res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.badSignature });
  try {
    await handleStripeEvent(event);
    return res.status(HttpStatus.Ok).json({ received: true });
  } catch (error) {
    Logger.error(`handling Stripe ${event.type} failed:`, error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const giveUsage = async (req: Request, res: Response) => {
  const { email, usd } = (req.body ?? {}) as { email?: unknown; usd?: unknown };
  const payer = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!EMAIL_PATTERN.test(payer)) return res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.giftEmail });
  const amount = typeof usd === 'number' ? Math.round(usd * 100) / 100 : Number.NaN;
  if (!(amount > 0 && amount <= USAGE_GIFT_MAX_USD)) {
    return res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.giftAmount });
  }
  try {
    const balance = await giftUsage(payer, amount);
    return res.status(HttpStatus.Ok).json({
      email: payer,
      giftedUsd: balance.giftedUsd,
      giftedLeftUsd: Math.max(0, balance.giftedUsd - balance.giftedUsedUsd),
    });
  } catch (error) {
    Logger.error('giving usage failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const getBillingTesters = async (_req: Request, res: Response) => {
  try {
    return res.status(HttpStatus.Ok).json({ emails: await listBillingTesters() });
  } catch (error) {
    Logger.error('listing billing testers failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};

export const putBillingTester = async (req: Request, res: Response) => {
  const { email, allowed } = (req.body ?? {}) as { email?: unknown; allowed?: unknown };
  const tester = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!EMAIL_PATTERN.test(tester) || typeof allowed !== 'boolean') {
    return res.status(HttpStatus.BadRequest).json({ error: BILLING_ERRORS.testerInput });
  }
  try {
    await setBillingTester(tester, allowed);
    return res.status(HttpStatus.Ok).json({ emails: await listBillingTesters() });
  } catch (error) {
    Logger.error('updating billing testers failed:', error);
    return res.status(HttpStatus.ServerError).json({ error: ERROR_MESSAGES.unexpected });
  }
};
