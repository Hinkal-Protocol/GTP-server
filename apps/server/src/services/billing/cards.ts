import { type BillingDetails, CARD_LOCK, type CardLock, PAY_AS_YOU_GO } from '@gtp/shared';
import type Stripe from 'stripe';
import { ENDED_SUBSCRIPTION_STATUSES, STRIPE_LIST_MAX, UNPAID_INVOICE_STATUSES } from '@/constants';
import { stripe } from './stripe';

const ownerOf = ({ customer }: Stripe.PaymentMethod): string | null =>
  typeof customer === 'string' ? customer : (customer?.id ?? null);

// A canceled subscription can still point at a card that was detached since
const methodOf = (method: string | Stripe.PaymentMethod | null, customerId: string): Stripe.PaymentMethod | null =>
  method && typeof method !== 'string' && ownerOf(method) === customerId ? method : null;

const subscriptionMethodOf = async (
  subscriptionId: string,
  customerId: string,
): Promise<Stripe.PaymentMethod | null> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['default_payment_method'] });
  return methodOf(subscription.default_payment_method, customerId);
};

export const defaultPaymentMethodOf = async (
  customerId: string,
  subscriptionIds: (string | null)[],
): Promise<Stripe.PaymentMethod | null> => {
  const ids = subscriptionIds.filter((id): id is string => Boolean(id));
  const found = (await Promise.all(ids.map((id) => subscriptionMethodOf(id, customerId)))).find(Boolean);
  if (found) return found;
  const customer = await stripe.customers.retrieve(customerId, {
    expand: ['invoice_settings.default_payment_method'],
  });
  if (customer.deleted) return null;
  const fallback = methodOf(customer.invoice_settings.default_payment_method, customerId);
  if (fallback) return fallback;
  const { data } = await stripe.customers.listPaymentMethods(customerId, { limit: 1 });
  return data[0] ?? null;
};

const methodIdOf = (method: string | Stripe.PaymentMethod | null): string | null =>
  typeof method === 'string' ? method : (method?.id ?? null);

const moveSubscriptionToCard = async (
  { id, schedule, default_payment_method: method }: Stripe.Subscription,
  card: string,
): Promise<void> => {
  if (methodIdOf(method) !== card) await stripe.subscriptions.update(id, { default_payment_method: card });
  if (!schedule || typeof schedule === 'string') return;
  // A scheduled plan switch puts the schedule's own card back on the subscription when it starts
  const scheduled = methodIdOf(schedule.default_settings.default_payment_method);
  if (scheduled && scheduled !== card) {
    await stripe.subscriptionSchedules.update(schedule.id, { default_settings: { default_payment_method: card } });
  }
};

export const moveSubscriptionsToDefaultCard = async (customerId: string): Promise<void> => {
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted) return;
  const card = methodIdOf(customer.invoice_settings.default_payment_method);
  if (!card) return;
  const { data } = await stripe.subscriptions.list({
    customer: customerId,
    limit: STRIPE_LIST_MAX,
    expand: ['data.schedule'],
  });
  const live = data.filter(({ status }) => !ENDED_SUBSCRIPTION_STATUSES.includes(status));
  await Promise.all(live.map((subscription) => moveSubscriptionToCard(subscription, card)));
};

interface SubscriptionLock {
  lock: CardLock;
  freeAt: number;
}

const lockOf = (subscriptions: Stripe.Subscription[], lock: CardLock, ending: CardLock): SubscriptionLock | null => {
  if (subscriptions.length === 0) return null;
  const freeAt = Math.max(...subscriptions.map(({ cancel_at: cancelAt }) => cancelAt ?? Infinity));
  return { lock: Number.isFinite(freeAt) ? ending : lock, freeAt };
};

const subscriptionLockOf = async (customerId: string): Promise<SubscriptionLock | null> => {
  const { data } = await stripe.subscriptions.list({ customer: customerId, limit: STRIPE_LIST_MAX });
  const live = data.filter(({ status }) => !ENDED_SUBSCRIPTION_STATUSES.includes(status));
  const isPayg = ({ metadata }: Stripe.Subscription): boolean => metadata?.kind === PAY_AS_YOU_GO;
  const locks = [
    lockOf(
      live.filter((subscription) => !isPayg(subscription)),
      CARD_LOCK.plan,
      CARD_LOCK.planEnding,
    ),
    lockOf(live.filter(isPayg), CARD_LOCK.payg, CARD_LOCK.paygEnding),
  ];
  return locks.reduce<SubscriptionLock | null>(
    (latest, lock) => (lock && (!latest || lock.freeAt > latest.freeAt) ? lock : latest),
    null,
  );
};

const unpaidBillsOf = async (customerId: string): Promise<Stripe.Invoice[]> => {
  const lists = await Promise.all(
    UNPAID_INVOICE_STATUSES.map((status) =>
      stripe.invoices.list({ customer: customerId, status, limit: STRIPE_LIST_MAX }),
    ),
  );
  return lists.flatMap(({ data }) => data).filter(({ amount_due: amountDue }) => amountDue > 0);
};

export type CardLockState = Pick<BillingDetails, 'cardLock' | 'cardFreeAt' | 'unpaidBillUrl'>;

export const NO_CARD_LOCK: CardLockState = { cardLock: null, cardFreeAt: null, unpaidBillUrl: null };

export const cardLockOf = async (customerId: string): Promise<CardLockState> => {
  const [subscriptionLock, unpaid] = await Promise.all([subscriptionLockOf(customerId), unpaidBillsOf(customerId)]);
  if (subscriptionLock) {
    const { lock, freeAt } = subscriptionLock;
    const cardFreeAt = Number.isFinite(freeAt) ? new Date(freeAt * 1000).toISOString() : null;
    return { cardLock: lock, cardFreeAt, unpaidBillUrl: null };
  }
  if (unpaid.length === 0) return NO_CARD_LOCK;
  const payable = unpaid.find(({ hosted_invoice_url: url }) => Boolean(url));
  return { cardLock: CARD_LOCK.unpaid, cardFreeAt: null, unpaidBillUrl: payable?.hosted_invoice_url ?? null };
};

export const removeCards = async (customerId: string): Promise<void> => {
  const { data, has_more: hasMore } = await stripe.customers.listPaymentMethods(customerId, {
    limit: STRIPE_LIST_MAX,
  });
  await Promise.all(data.map(({ id }) => stripe.paymentMethods.detach(id)));
  if (hasMore) await removeCards(customerId);
};
