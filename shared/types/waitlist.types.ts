import type { WAITLIST_JOIN_STATUS } from '../constants/waitlist.constants';

export enum WaitlistIntent {
  Hiring = 'hiring',
  Tenant = 'tenant',
  Deal = 'deal',
  Other = 'other',
}

export type WaitlistJoinStatus = (typeof WAITLIST_JOIN_STATUS)[keyof typeof WAITLIST_JOIN_STATUS];

export interface WaitlistJoinResponse {
  status: WaitlistJoinStatus;
}

export interface WaitlistIntentBody {
  email: string;
  intent: WaitlistIntent;
  note?: string;
}
