import { type CheckoutKind, type PaidPlan, PAY_AS_YOU_GO } from '@gtp/shared';
import { PAYG_LOOKUP_KEY, STRIPE_LOOKUP_KEYS } from '@/constants';
import { stripe } from './stripe';

const PLANS = Object.keys(STRIPE_LOOKUP_KEYS) as PaidPlan[];

const cache: { prices?: Promise<Record<PaidPlan, string>>; payg?: Promise<string> } = {};

const loadPrices = async (): Promise<Record<PaidPlan, string>> => {
  const { data } = await stripe.prices.list({ lookup_keys: Object.values(STRIPE_LOOKUP_KEYS), limit: PLANS.length });
  const byKey = new Map(data.map((price) => [price.lookup_key, price.id]));
  return Object.fromEntries(PLANS.map((plan) => [plan, byKey.get(STRIPE_LOOKUP_KEYS[plan]) ?? ''])) as Record<
    PaidPlan,
    string
  >;
};

const prices = (): Promise<Record<PaidPlan, string>> => {
  cache.prices ??= loadPrices().catch((error: unknown) => {
    cache.prices = undefined;
    throw error;
  });
  return cache.prices;
};

export const isPaidPlan = (value: unknown): value is PaidPlan =>
  typeof value === 'string' && PLANS.includes(value as PaidPlan);

export const isCheckoutKind = (value: unknown): value is CheckoutKind => value === PAY_AS_YOU_GO || isPaidPlan(value);

export const priceIdOf = async (plan: PaidPlan): Promise<string> => (await prices())[plan];

export const planOfPrice = async (priceId: string): Promise<PaidPlan | null> => {
  const all = await prices();
  return PLANS.find((plan) => all[plan] === priceId) ?? null;
};

const loadPaygPrice = async (): Promise<string> => {
  const { data } = await stripe.prices.list({ lookup_keys: [PAYG_LOOKUP_KEY], limit: 1 });
  const [price] = data;
  if (!price) throw new Error(`No Stripe price with lookup key ${PAYG_LOOKUP_KEY}`);
  return price.id;
};

export const paygPriceId = (): Promise<string> => {
  cache.payg ??= loadPaygPrice().catch((error: unknown) => {
    cache.payg = undefined;
    throw error;
  });
  return cache.payg;
};
