import type { ADMIN_LIMIT_STATE, ADMIN_PLANS, ADMIN_SORT_DIRECTIONS, ADMIN_USER_SORTS } from '@/constants';
import type { UsageLedger } from './usage.types';

export type AdminPlan = (typeof ADMIN_PLANS)[number];
export type AdminLimitState = (typeof ADMIN_LIMIT_STATE)[keyof typeof ADMIN_LIMIT_STATE];
export type AdminUserSort = (typeof ADMIN_USER_SORTS)[number];
export type AdminSortDirection = (typeof ADMIN_SORT_DIRECTIONS)[number];

export interface AdminRange {
  from: Date | null;
  to: Date | null;
}

export interface AdminTeamLink {
  teamId: string;
  ownerEmail: string;
  role: string;
  plan: string | null;
  status: string | null;
}

export interface AdminBillingUser {
  id: string;
  email: string;
  name: string;
  createdAt: string | null;
  accessGrantedAt: string | null;
  lastActiveAt: string | null;
  plan: AdminPlan;
  status: string | null;
  canceling: boolean;
  renewsAt: string | null;
  team: AdminTeamLink | null;
  teamShared: boolean;
  ledger: UsageLedger;
  paygOn: boolean;
  paygLimitUsd: number | null;
  paygUsedUsd: number;
  overUsd: number;
  overageUsd: number;
  limit: AdminLimitState;
  costUsd: number;
  paidUsd: number;
  requestsAsked: number;
}

export interface AdminUserQuery {
  search: string;
  plan: AdminPlan | null;
  status: string | null;
  limit: AdminLimitState | null;
  overage: boolean | null;
  minUsedPercent: number | null;
  maxUsedPercent: number | null;
  sort: AdminUserSort;
  direction: AdminSortDirection;
  page: number;
  pageSize: number | null;
}

export interface AdminUserPage {
  users: AdminBillingUser[];
  total: number;
  page: number;
  pageSize: number;
  billingAvailable: boolean;
}

export interface AdminRevenue {
  totalUsd: number;
  planUsd: number;
  paygUsd: number;
  invoices: number;
  truncated: boolean;
}

export interface AdminBillingOverview {
  users: {
    total: number;
    active: number;
    paid: number;
    free: number;
    byPlan: Record<AdminPlan, number>;
  };
  teams: number;
  subscriptions: { active: number; canceling: number; overdue: number };
  revenue: AdminRevenue | null;
  mrrUsd: number;
  costUsd: number;
  allocatedUsd: number;
  usedUsd: number;
  paygUsedUsd: number;
  overUsd: number;
  limits: { near: number; over: number };
  watch: AdminBillingUser[];
}

export interface AdminBalance {
  payer: string;
  plan: string | null;
  status: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  cancelsAt: string | null;
  monthlyUsd: number;
  monthlyUsedUsd: number;
  giftedUsd: number;
  giftedUsedUsd: number;
  freeUsd: number;
  freeUsedUsd: number;
  overUsd: number;
  tokensUsed: number;
  heldUsd: number;
  stripeCustomerId: string | null;
  subscriptionId: string | null;
  payg: {
    subscriptionId: string | null;
    status: string | null;
    limitUsd: number | null;
    usedUsd: number;
    reportedUsd: number;
    periodStart: string | null;
    periodEnd: string | null;
  };
  ledger: UsageLedger;
}

export interface AdminCostRow {
  key: string;
  calls: number;
  tokens: number;
  usd: number;
}

export interface AdminInvoice {
  id: string;
  number: string | null;
  status: string | null;
  createdAt: string;
  paidAt: string | null;
  amountDueUsd: number;
  amountPaidUsd: number;
  currency: string;
  plan: string | null;
  payAsYouGo: boolean;
}

export interface AdminSubscription {
  id: string;
  kind: string | null;
  status: string;
  createdAt: string;
  periodEnd: string | null;
  cancelAt: string | null;
  canceledAt: string | null;
  endedAt: string | null;
}

export interface AdminUserDetail {
  user: AdminBillingUser;
  personal: AdminBalance | null;
  team: AdminBalance | null;
  activity: {
    signedOutAt: string | null;
    requestsAnswered: number;
    lastAskedAt: string | null;
  };
  costsByFeature: AdminCostRow[];
  costsByDay: AdminCostRow[];
  invoices: AdminInvoice[];
  subscriptions: AdminSubscription[];
  billingAvailable: boolean;
}
