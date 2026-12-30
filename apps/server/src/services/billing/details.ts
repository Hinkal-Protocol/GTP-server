import type { BillingCard, BillingDetails, BillingInvoice } from '@gtp/shared';
import type Stripe from 'stripe';
import { STRIPE_AUTO_PAGING_MAX, STRIPE_LIST_MAX } from '@/constants';
import { peekBalance } from '@/services/usage/balances';
import { cardLockOf, defaultPaymentMethodOf, NO_CARD_LOCK } from './cards';
import { paygPriceId, planOfPrice } from './prices';
import { stripe } from './stripe';

const cardOf = (method: Stripe.PaymentMethod | null): BillingCard | null => {
  if (!method) return null;
  if (!method.card) return { brand: method.type, last4: null, expMonth: null, expYear: null };
  const { brand, last4, exp_month: expMonth, exp_year: expYear } = method.card;
  return { brand, last4, expMonth, expYear };
};

const priceOfInvoice = ({ lines }: Stripe.Invoice): string | null => {
  const [biggest] = [...lines.data].sort((a, b) => b.amount - a.amount);
  const price = biggest?.pricing?.price_details?.price;
  return (typeof price === 'string' ? price : price?.id) ?? null;
};

export const invoiceOf = async (invoice: Stripe.Invoice): Promise<BillingInvoice> => {
  const priceId = priceOfInvoice(invoice);
  return {
    id: invoice.id,
    paidAt: new Date((invoice.status_transitions.paid_at ?? invoice.created) * 1000).toISOString(),
    plan: priceId ? await planOfPrice(priceId) : null,
    payAsYouGo: priceId !== null && priceId === (await paygPriceId()),
    amount: invoice.amount_paid / 100,
    currency: invoice.currency,
    url: invoice.hosted_invoice_url ?? null,
  };
};

export const billingDetailsFor = async (email: string): Promise<BillingDetails> => {
  const { stripeCustomerId, subscriptionId, paygSubscriptionId } = await peekBalance(email);
  if (!stripeCustomerId) return { card: null, ...NO_CARD_LOCK, invoices: [] };
  const [card, invoices] = await Promise.all([
    defaultPaymentMethodOf(stripeCustomerId, [subscriptionId, paygSubscriptionId]),
    stripe.invoices
      .list({ customer: stripeCustomerId, status: 'paid', limit: STRIPE_LIST_MAX })
      .autoPagingToArray({ limit: STRIPE_AUTO_PAGING_MAX }),
  ]);
  const charged = invoices.filter(({ amount_paid: amountPaid }) => amountPaid > 0);
  const [lock, shown] = await Promise.all([
    card ? cardLockOf(stripeCustomerId) : NO_CARD_LOCK,
    Promise.all(charged.map(invoiceOf)),
  ]);
  return { card: cardOf(card), ...lock, invoices: shown };
};
