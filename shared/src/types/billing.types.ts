import type { CARD_LOCK, PAY_AS_YOU_GO, PLAN_PRICE_USD } from '../constants/billing.constants';

export type PaidPlan = keyof typeof PLAN_PRICE_USD;

export type CardLock = (typeof CARD_LOCK)[keyof typeof CARD_LOCK];

export type CheckoutKind = PaidPlan | typeof PAY_AS_YOU_GO;

export interface CheckoutRequest {
  kind: CheckoutKind;
  limitUsd?: number;
}

export interface CheckoutStart {
  clientSecret: string;
}

export interface CheckoutResult {
  status: string;
  kind: CheckoutKind;
  teamId: string | null;
}

export interface PortalLink {
  url: string;
}

export interface PaygRequest {
  limitUsd: number;
}

export interface PortalRequest {
  team?: boolean;
  card?: boolean;
  fromSettings?: boolean;
}

export interface PlanRequest {
  team: boolean;
}

export interface PlanSwitchRequest {
  plan: PaidPlan;
  chargeUsd: number;
}

export interface PlanSwitchQuote {
  from: PaidPlan;
  plan: PaidPlan;
  upgrade: boolean;
  priceUsd: number;
  creditUsd: number;
  chargeUsd: number;
  startsNow: boolean;
  startsAt: string | null;
}

export interface PlanSwitchResult {
  payUrl: string | null;
}

export interface BillingCard {
  brand: string;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
}

export interface BillingInvoice {
  id: string;
  paidAt: string;
  plan: PaidPlan | null;
  payAsYouGo: boolean;
  amount: number;
  currency: string;
  url: string | null;
}

export interface BillingDetails {
  card: BillingCard | null;
  cardLock: CardLock | null;
  cardFreeAt: string | null;
  unpaidBillUrl: string | null;
  invoices: BillingInvoice[];
}
