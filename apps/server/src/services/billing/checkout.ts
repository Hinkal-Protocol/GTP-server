import { type PaidPlan, PAY_AS_YOU_GO } from '@gtp/shared';
import type Stripe from 'stripe';
import { STRIPE_LIST_MAX, STRIPE_PORTAL_CONFIGURATION, STRIPE_TEAM_PORTAL_CONFIGURATION } from '@/constants';
import { billingSettingsUrl, checkoutReturnUrl, pricingUrl } from '@/functions/http';
import { balanceOf, peekBalance } from '@/services/usage/balances';
import { isTeamPayer } from '@/services/usage/spend';
import { saveCustomer, setPaygLimit } from './grants';
import { isPaidPlan, paygPriceId, priceIdOf } from './prices';
import { stripe } from './stripe';

const PAYMENT_METHODS: Stripe.Checkout.SessionCreateParams.AllowedPaymentMethodType[] = ['card', 'link'];

const customerFor = async (payer: string, email: string): Promise<string> => {
  const balance = await balanceOf(payer);
  if (balance.stripeCustomerId) return balance.stripeCustomerId;
  const customer = await stripe.customers.create({ email, metadata: { payer } });
  const saved = await saveCustomer(payer, customer.id);
  if (saved !== customer.id) await stripe.customers.del(customer.id);
  return saved;
};

const expireUnpaidPlanCheckouts = async (customer: string, sessionId: string): Promise<void> => {
  const { data } = await stripe.checkout.sessions.list({
    customer,
    status: 'open',
    starting_after: sessionId,
    limit: STRIPE_LIST_MAX,
  });
  const planCheckouts = data.filter(({ metadata }) => isPaidPlan(metadata?.kind));
  await Promise.all(planCheckouts.map(({ id }) => stripe.checkout.sessions.expire(id)));
};

export const startCheckout = async (payer: string, email: string, kind: PaidPlan): Promise<string> => {
  const metadata = { payer, kind };
  const customer = await customerFor(payer, email);
  const session = await stripe.checkout.sessions.create({
    ui_mode: 'embedded_page',
    mode: 'subscription',
    allowed_payment_method_types: PAYMENT_METHODS,
    customer,
    line_items: [{ price: await priceIdOf(kind), quantity: 1 }],
    return_url: checkoutReturnUrl(kind),
    metadata,
    subscription_data: { metadata, billing_mode: { type: 'flexible' } },
  });
  await expireUnpaidPlanCheckouts(customer, session.id);
  return session.client_secret ?? '';
};

export const startPaygCheckout = async (email: string, limitUsd: number): Promise<string> => {
  const metadata = { payer: email, kind: PAY_AS_YOU_GO };
  await setPaygLimit(email, limitUsd);
  const session = await stripe.checkout.sessions.create({
    ui_mode: 'embedded_page',
    mode: 'subscription',
    allowed_payment_method_types: PAYMENT_METHODS,
    customer: await customerFor(email, email),
    line_items: [{ price: await paygPriceId() }],
    adaptive_pricing: { enabled: false },
    return_url: checkoutReturnUrl(PAY_AS_YOU_GO),
    metadata,
    subscription_data: { metadata, billing_mode: { type: 'flexible' } },
  });
  return session.client_secret ?? '';
};

export const portalUrlFor = async (payer: string, card = false, fromSettings = false): Promise<string | null> => {
  const balance = await peekBalance(payer);
  if (!balance.stripeCustomerId) return null;
  const session = await stripe.billingPortal.sessions.create({
    customer: balance.stripeCustomerId,
    configuration: isTeamPayer(payer) ? STRIPE_TEAM_PORTAL_CONFIGURATION : STRIPE_PORTAL_CONFIGURATION,
    return_url: fromSettings ? billingSettingsUrl() : pricingUrl(),
    ...(card && { flow_data: { type: 'payment_method_update' } }),
  });
  return session.url;
};
