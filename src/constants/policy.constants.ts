export const ISO_DATE_LENGTH = 10;
export const ISO_MONTH_LENGTH = 7;
export const ISO_YEAR_LENGTH = 4;

export const JUDGE_TEMPERATURE = 0;
export const JUDGE_MAX_TOKENS = 32000;
export const SPAN_DECIMALS = 1;
export const MAX_REASONS = 8;
export const MAX_REASONS_IN_DEPTH = 16;
export const FACT_CHECK_MAX_TOKENS = 32000;

export const REASON_SOURCE_ALIASES: Record<string, string> = {
  email: 'gmail',
  mail: 'gmail',
  'google mail': 'gmail',
};

export const DIRECT_EVENT_LIMIT = 800;
export const NOTES_MAX_TOKENS = 64000;
export const NOTES_BATCH_SIZE = 250;
// Notes across all batches are capped so the judge's input stays well inside the model's context with many accounts.
export const NOTES_TOTAL_MAX = 600;
export const NOTES_PER_BATCH_MIN = 8;
export const NOTES_PER_BATCH_MAX = 40;
export const NOTES_CONCURRENCY = 12;
