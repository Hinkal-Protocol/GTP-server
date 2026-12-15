import type { EMAIL_CODE_OUTCOME } from '@gtp/shared';
import type { ASKER_OUTCOME } from '@/constants';

export interface AskerIdentity {
  email: string;
  name: string;
}

// Who made a request: a signed-in or verified email, or a guest holding an invite
export interface Caller {
  by: string;
  email: string | null;
}

export type AskerOutcome = (typeof ASKER_OUTCOME)[keyof typeof ASKER_OUTCOME];

export type EmailCodeOutcome = (typeof EMAIL_CODE_OUTCOME)[keyof typeof EMAIL_CODE_OUTCOME];

export type EmailCodeIssue =
  { sent: true; resendInMs: number } | { sent: false; retryInMs: number; pending: boolean; error: string };
