export interface UsageBucket {
  at: Date;
  usd: number;
}

export interface UsageBalanceDocument {
  payer: string;
  plan: string | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  monthlyUsd: number;
  monthlyUsedUsd: number;
  carriedPlan: string | null;
  carriedUsd: number;
  carriedUsedUsd: number;
  giftedUsd: number;
  giftedUsedUsd: number;
  freeUsd: number;
  freeUsedUsd: number;
  overUsd: number;
  buckets: UsageBucket[];
  tokensUsed: number;
  stripeCustomerId: string | null;
  subscriptionId: string | null;
  status: string | null;
  cancelsAt: Date | null;
  paygSubscriptionId: string | null;
  paygStatus: string | null;
  paygLimitUsd: number | null;
  paygPeriodStart: Date | null;
  paygPeriodEnd: Date | null;
  paygUsedUsd: number;
  paygReportedUsd: number;
  revision: number;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

type CarriedField = 'carriedPlan' | 'carriedUsd' | 'carriedUsedUsd';

type GiftedField = 'giftedUsd' | 'giftedUsedUsd';

type PaygField =
  | 'paygSubscriptionId'
  | 'paygStatus'
  | 'paygLimitUsd'
  | 'paygPeriodStart'
  | 'paygPeriodEnd'
  | 'paygUsedUsd'
  | 'paygReportedUsd';

export type CarriedUsage = Pick<UsageBalanceDocument, CarriedField>;

export type StoredUsageBalance = Omit<UsageBalanceDocument, CarriedField | GiftedField | PaygField> &
  Partial<Pick<UsageBalanceDocument, CarriedField | GiftedField | PaygField>>;

export type UsageSpend = Pick<
  UsageBalanceDocument,
  'carriedUsedUsd' | 'monthlyUsedUsd' | 'giftedUsedUsd' | 'freeUsedUsd' | 'paygUsedUsd' | 'overUsd' | 'buckets'
>;

export interface PaygPeriod {
  payer: string;
  subscriptionId: string;
  status: string;
  start: Date;
  end: Date;
}
