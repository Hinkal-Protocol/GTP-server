import type { UTM_EVENT } from '@/constants';

export type UtmEvent = (typeof UTM_EVENT)[keyof typeof UTM_EVENT];

export interface UtmActivity {
  email: string;
  event: UtmEvent;
  questionCount?: number;
  paidUsd?: number;
  refId?: string;
}

export interface UtmSourceRow {
  utmSource: string;
  visits: number;
  signIns: number;
  questions: number;
  answers: number;
  paidUsd: number;
}
