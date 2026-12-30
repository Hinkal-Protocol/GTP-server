export interface UsageBucket {
  at: Date;
  usd: number;
}

export interface UsageHold {
  questionId: string;
  usd: number;
  at: Date;
}

export type CheckNeed = Pick<UsageHold, 'questionId' | 'usd'>;

export interface UsageBalanceDocument {
  payer: string;
  payerHash: string;
  plan: string | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  monthlyUsd: number;
  monthlyUsedUsd: number;
  giftedUsd: number;
  giftedUsedUsd: number;
  freeUsd: number;
  freeUsedUsd: number;
  overUsd: number;
  buckets: UsageBucket[];
  holds: UsageHold[];
  holdsRevision: number;
  tokensUsed: number;
  stripeCustomerId: string | null;
  subscriptionId: string | null;
  status: string | null;
  cancelsAt: Date | null;
  scheduledPlan: string | null;
  earlyStartTried: boolean;
  switchClaimedUntil: Date | null;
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

type GiftedField = 'giftedUsd' | 'giftedUsedUsd';

type PaygField =
  | 'paygSubscriptionId'
  | 'paygStatus'
  | 'paygLimitUsd'
  | 'paygPeriodStart'
  | 'paygPeriodEnd'
  | 'paygUsedUsd'
  | 'paygReportedUsd';

type HoldField = 'holds' | 'holdsRevision';

type ScheduleField = 'scheduledPlan' | 'earlyStartTried' | 'switchClaimedUntil';

type AddedField = GiftedField | PaygField | HoldField | ScheduleField;

export type StoredUsageBalance = Omit<UsageBalanceDocument, AddedField> &
  Partial<Pick<UsageBalanceDocument, AddedField>>;

export type UsageSpend = Pick<
  UsageBalanceDocument,
  'monthlyUsedUsd' | 'giftedUsedUsd' | 'freeUsedUsd' | 'paygUsedUsd' | 'overUsd' | 'buckets'
>;

export type UsageWallet = 'monthly' | 'gifted' | 'free' | 'payg';

export type UsageRooms = Record<UsageWallet, number>;

export interface SettledUsage {
  rooms: UsageRooms;
  owedUsd: number;
}

export interface PaygPeriod {
  payer: string;
  subscriptionId: string;
  status: string;
  start: Date;
  end: Date;
}

export interface UsageLedger {
  allocatedUsd: number;
  usedUsd: number;
  remainingUsd: number;
  usedPercent: number;
}
