import { type PaidPlan, PAY_AS_YOU_GO, PAYG_BILL_AT_USD } from '@gtp/shared';
import type Stripe from 'stripe';
import { CENTS_PER_USD, STRIPE_SUBSCRIPTION_STATUS, UTM_EVENT, UTM_PAID_CURRENCY } from '@/constants';
import { Logger } from '@/functions/utils';
import { TeamModel } from '@/models';
import { activateTeam } from '@/services/teams/teams';
import { isTeamPayer, teamIdOfPayer } from '@/services/usage/spend';
import type { TeamDocument } from '@/types';
import { moveSubscriptionsToDefaultCard } from './cards';
import { endPayg, endPlan, markPaygCanceling, startPlanPeriod, syncPaygPeriod, updatePlan } from './grants';
import { chargeDraftsOf, chargePaygDraft } from './invoices';
import { reportPaygUsage } from './meter';
import { planOfPrice } from './prices';
import { cancelSubscription, stripe } from './stripe';
import { recordUtmActivity } from '../utm/utm';

const secondsToDate = (seconds: number): Date => new Date(seconds * 1000);

const idOf = (value: string | { id: string } | null | undefined): string | null =>
  typeof value === 'string' ? value : (value?.id ?? null);

export const scheduledPlanOf = async (subscription: Stripe.Subscription): Promise<PaidPlan | null> => {
  const scheduleId = idOf(subscription.schedule);
  if (!scheduleId) return null;
  const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);
  const now = Date.now() / 1000;
  const next = schedule.phases.find((phase) => phase.start_date > now);
  const priceId = idOf(next?.items[0]?.price);
  if (!priceId || priceId === subscription.items.data[0]?.price.id) return null;
  return planOfPrice(priceId);
};

const isPaid = (invoice: Stripe.Subscription['latest_invoice']): boolean =>
  typeof invoice === 'object' && invoice?.status === 'paid';

const syncPayg = async (subscription: Stripe.Subscription, payer: string): Promise<void> => {
  await reportPaygUsage(payer).catch((error: unknown) => Logger.error('Reporting pay-as-you-go usage failed:', error));
  if (subscription.status === STRIPE_SUBSCRIPTION_STATUS.canceled) {
    await endPayg(payer, subscription.id);
    await chargeDraftsOf(subscription.id);
    return;
  }
  if (subscription.cancel_at) {
    await markPaygCanceling(payer, subscription.id);
    return;
  }
  const [item] = subscription.items.data;
  if (!item) return;
  const kept = await syncPaygPeriod({
    payer,
    subscriptionId: subscription.id,
    status: subscription.status,
    start: secondsToDate(item.current_period_start),
    end: secondsToDate(item.current_period_end),
  });
  if (!kept) {
    await stripe.subscriptions.cancel(subscription.id, { invoice_now: false, prorate: false });
    return;
  }
  if (item.billing_thresholds?.usage_gte !== PAYG_BILL_AT_USD) {
    await stripe.subscriptionItems.update(item.id, { billing_thresholds: { usage_gte: PAYG_BILL_AT_USD } });
  }
  reportPaygUsage(payer).catch((error: unknown) => Logger.error('Reporting pay-as-you-go usage failed:', error));
};

export const syncSubscription = async (subscriptionId: string): Promise<void> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['latest_invoice'] });
  const { payer, kind } = subscription.metadata;
  if (!payer) return;
  if (kind === PAY_AS_YOU_GO) {
    await syncPayg(subscription, payer);
    return;
  }
  if (subscription.status === STRIPE_SUBSCRIPTION_STATUS.canceled) {
    await endPlan(payer, subscriptionId);
    return;
  }
  const [item] = subscription.items.data;
  const plan = item ? await planOfPrice(item.price.id) : null;
  const paid = subscription.status === STRIPE_SUBSCRIPTION_STATUS.active && isPaid(subscription.latest_invoice);
  if (item && plan && paid) {
    const kept = await startPlanPeriod({
      payer,
      plan,
      start: secondsToDate(item.current_period_start),
      end: secondsToDate(item.current_period_end),
      subscriptionId,
      customerId: idOf(subscription.customer),
    });
    if (!kept) {
      Logger.error(`subscription ${subscriptionId} is a second paid plan; cancelling it, refund needed`);
      await cancelSubscription(subscriptionId);
      return;
    }
    if (isTeamPayer(payer)) await activateTeam(teamIdOfPayer(payer), subscriptionId);
  }
  await updatePlan({
    payer,
    status: subscription.status,
    cancelsAt: subscription.cancel_at ? secondsToDate(subscription.cancel_at) : null,
    scheduledPlan: await scheduledPlanOf(subscription),
    subscriptionId,
  });
};

const subscriptionOfInvoice = (invoice: Stripe.Invoice): string | null =>
  idOf(invoice.parent?.subscription_details?.subscription);

const recordPaidInvoice = async (invoice: Stripe.Invoice): Promise<void> => {
  const payer = invoice.parent?.subscription_details?.metadata?.payer;
  if (!payer || !invoice.id) return;
  if (invoice.currency !== UTM_PAID_CURRENCY || invoice.amount_paid <= 0) return;
  try {
    const email = isTeamPayer(payer)
      ? (await TeamModel.findOne({ teamId: teamIdOfPayer(payer) }, { ownerEmail: 1 }).lean<TeamDocument>())?.ownerEmail
      : payer;
    if (!email) return;
    recordUtmActivity({
      email,
      event: UTM_EVENT.paid,
      paidUsd: invoice.amount_paid / CENTS_PER_USD,
      refId: invoice.id,
    });
  } catch (error) {
    Logger.error('recording a paid invoice for utm failed:', error);
  }
};

export const fulfillCheckoutSession = async (session: Stripe.Checkout.Session): Promise<void> => {
  const { payer, kind } = session.metadata ?? {};
  const settled = kind === PAY_AS_YOU_GO || session.payment_status === 'paid';
  if (!payer || session.status !== 'complete' || !settled) return;
  const subscriptionId = idOf(session.subscription);
  if (!subscriptionId) return;
  await syncSubscription(subscriptionId);
};

export const handleStripeEvent = async (event: Stripe.Event): Promise<void> => {
  switch (event.type) {
    case 'checkout.session.completed':
      await fulfillCheckoutSession(event.data.object);
      break;
    case 'invoice.created':
      if (event.data.object.billing_reason === 'subscription_threshold') await chargePaygDraft(event.data.object);
      break;
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      if (event.type === 'invoice.paid') recordPaidInvoice(event.data.object);
      const subscriptionId = subscriptionOfInvoice(event.data.object);
      if (subscriptionId) await syncSubscription(subscriptionId);
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncSubscription(event.data.object.id);
      break;
    case 'customer.updated':
      if (event.data.previous_attributes?.invoice_settings?.default_payment_method !== undefined) {
        await moveSubscriptionsToDefaultCard(event.data.object.id);
      }
      break;
    default:
      break;
  }
};
