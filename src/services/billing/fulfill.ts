import { PAY_AS_YOU_GO, PAYG_BILL_AT_USD } from '@gtp/shared';
import type Stripe from 'stripe';
import { STRIPE_SUBSCRIPTION_STATUS } from '@/constants';
import { Logger } from '@/functions/utils';
import { activateTeam } from '@/services/teams/teams';
import { isTeamPayer, teamIdOfPayer } from '@/services/usage/spend';
import { endPayg, endPlan, markPaygCanceling, startPlanPeriod, syncPaygPeriod, updatePlan } from './grants';
import { chargeDraftsOf, chargePaygDraft } from './invoices';
import { reportPaygUsage } from './meter';
import { planOfPrice } from './prices';
import { stripe } from './stripe';

const secondsToDate = (seconds: number): Date => new Date(seconds * 1000);

const idOf = (value: string | { id: string } | null | undefined): string | null =>
  typeof value === 'string' ? value : (value?.id ?? null);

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
    await startPlanPeriod({
      payer,
      plan,
      start: secondsToDate(item.current_period_start),
      end: secondsToDate(item.current_period_end),
      subscriptionId,
      customerId: idOf(subscription.customer),
    });
    if (isTeamPayer(payer)) await activateTeam(teamIdOfPayer(payer), subscriptionId);
  }
  await updatePlan({
    payer,
    status: subscription.status,
    cancelsAt: subscription.cancel_at ? secondsToDate(subscription.cancel_at) : null,
    subscriptionId,
  });
};

const subscriptionOfInvoice = (invoice: Stripe.Invoice): string | null =>
  idOf(invoice.parent?.subscription_details?.subscription);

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
      await chargePaygDraft(event.data.object);
      break;
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const subscriptionId = subscriptionOfInvoice(event.data.object);
      if (subscriptionId) await syncSubscription(subscriptionId);
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncSubscription(event.data.object.id);
      break;
    default:
      break;
  }
};
