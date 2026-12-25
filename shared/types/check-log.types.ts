import type { CHECK_LOG_EVENTS, CHECK_LOG_FIELDS } from '../constants';
import type { AccountId } from './connector.types';
import type { GranolaTool } from './granola.types';

export type CheckLogEvent = (typeof CHECK_LOG_EVENTS)[number];
export type CheckLogValues = Partial<
  Record<(typeof CHECK_LOG_FIELDS)[number], number | boolean | AccountId | GranolaTool>
>;

export interface CheckLogEntry {
  event: CheckLogEvent;
  values: CheckLogValues;
  questionId?: string;
}

export interface CheckLogsInput {
  entries: CheckLogEntry[];
}
