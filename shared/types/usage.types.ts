export interface UsagePart {
  leftPercent: number;
}

export interface UsageDatedPart extends UsagePart {
  endsAt: string;
}

export interface UsagePaygPart {
  on: boolean;
  overdue: boolean;
  usable: boolean;
  limitUsd: number | null;
  usedUsd: number;
  owedUsd: number;
  checkReserveUsd: number;
  resetsAt: string | null;
}

export interface UsageSummary {
  plan: string | null;
  leftPercent: number;
  resetsAt: string | null;
  monthly: UsageDatedPart | null;
  gifted: UsagePart | null;
  free: UsagePart | null;
  payg: UsagePaygPart | null;
  tokensUsed: number;
  anonymous: boolean;
  subscribed: boolean;
  cancelsAt: string | null;
  endsOnCancel: boolean;
  scheduledPlan: string | null;
  canPayForCheck: boolean;
}
