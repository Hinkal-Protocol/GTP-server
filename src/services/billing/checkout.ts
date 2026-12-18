import { type PaidPlan, PAY_AS_YOU_GO } from '@gtp/shared';
import type Stripe from 'stripe';
import { STRIPE_PORTAL_CONFIGURATION, STRIPE_TEAM_PORTAL_CONFIGURATION } from '@/constants';
import { billingSettingsUrl, checkoutReturnUrl, pricingUrl } from '@/functions/http';
import { balanceOf, peekBalance } from '@/services/usage/balances';
import { isTeamPayer } from '@/services/usage/spend';
import { saveCustomer, setPaygLimit } from './grants';
import { paygPriceId, priceIdOf } from './prices';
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

export const startCheckout = async (payer: string, email: string, kind: PaidPlan): Promise<string> => {
  const metadata = { payer, kind };
  const session = await stripe.checkout.sessions.create({
    ui_mode: 'embedded_page',
    mode: 'subscription',
    allowed_payment_method_types: PAYMENT_METHODS,
    customer: await customerFor(payer, email),
    line_items: [{ price: await priceIdOf(kind), quantity: 1 }],
    return_url: checkoutReturnUrl(kind),
    metadata,
    subscription_data: { metadata, billing_mode: { type: 'flexible' } },
  });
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

const switchFlow = async (
  subscriptionId: string,
  plan: PaidPlan,
): Promise<Stripe.BillingPortal.SessionCreateParams.FlowData | undefined> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const [item] = subscription.items.data;
  const price = await priceIdOf(plan);
  if (!item || item.price.id === price) return undefined;
  return {
    type: 'subscription_update_confirm',
    subscription_update_confirm: { subscription: subscriptionId, items: [{ id: item.id, price, quantity: 1 }] },
    after_completion: { type: 'redirect', redirect: { return_url: pricingUrl() } },
  };
};

const flowFor = async (
  subscriptionId: string | null,
  plan: PaidPlan | null,
  card: boolean,
): Promise<Stripe.BillingPortal.SessionCreateParams.FlowData | undefined> => {
  if (card) return { type: 'payment_method_update' };
  return plan && subscriptionId ? switchFlow(subscriptionId, plan) : undefined;
};

export const portalUrlFor = async (
  payer: string,
  plan: PaidPlan | null,
  card = false,
  fromSettings = false,
): Promise<string | null> => {
  const balance = await peekBalance(payer);
  if (!balance.stripeCustomerId) return null;
  const flow = await flowFor(balance.subscriptionId, plan, card);
  const session = await stripe.billingPortal.sessions.create({
    customer: balance.stripeCustomerId,
    configuration: isTeamPayer(payer) ? STRIPE_TEAM_PORTAL_CONFIGURATION : STRIPE_PORTAL_CONFIGURATION,
    return_url: fromSettings ? billingSettingsUrl() : pricingUrl(),
    ...(flow && { flow_data: flow }),
  });
  return session.url;
};
