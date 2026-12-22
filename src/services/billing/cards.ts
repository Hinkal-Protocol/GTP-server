import type Stripe from 'stripe';
import { stripe } from './stripe';

const methodOf = (method: string | Stripe.PaymentMethod | null): Stripe.PaymentMethod | null =>
  method && typeof method !== 'string' ? method : null;

const subscriptionMethodOf = async (subscriptionId: string): Promise<Stripe.PaymentMethod | null> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['default_payment_method'] });
  return methodOf(subscription.default_payment_method);
};

export const defaultPaymentMethodOf = async (
  customerId: string,
  subscriptionIds: (string | null)[],
): Promise<Stripe.PaymentMethod | null> => {
  const ids = subscriptionIds.filter((id): id is string => Boolean(id));
  const found = (await Promise.all(ids.map(subscriptionMethodOf))).find(Boolean);
  if (found) return found;
  const customer = await stripe.customers.retrieve(customerId, {
    expand: ['invoice_settings.default_payment_method'],
  });
  if (customer.deleted) return null;
  const fallback = methodOf(customer.invoice_settings.default_payment_method);
  if (fallback) return fallback;
  const { data } = await stripe.customers.listPaymentMethods(customerId, { limit: 1 });
  return data[0] ?? null;
};
