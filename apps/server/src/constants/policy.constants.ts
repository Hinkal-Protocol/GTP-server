export const ISO_DATE_LENGTH = 10;
export const ISO_MINUTE_LENGTH = 16;
export const PREVIOUS_LOCAL_DAY_BEFORE_UTC_HOUR = 8; // 08:00 UTC
export const NEXT_LOCAL_DAY_FROM_UTC_HOUR = 14; // 14:00 UTC
export const ISO_MONTH_LENGTH = 7;
export const ISO_YEAR_LENGTH = 4;

export const JUDGE_TEMPERATURE = 0;
export const JUDGE_MAX_TOKENS = 32000;
export const MAX_REASONS = 8;
export const MAX_REASONS_IN_DEPTH = 16;
export const UNSHAREABLE_SUMMARY =
  'GTP found an answer, but it holds details GTP never shares, such as passwords, keys or seed phrases.';
export const FACT_CHECK_MAX_TOKENS = 32000;
export const QUESTION_LANGUAGE_MAX_TOKENS = 200;
export const LANGUAGE_NAME = /^[\p{L} ()-]{2,40}$/u;
export const CLAIM_CHECK_MAX_TOKENS = 32000;
export const CLAIM_CHECK_RECORDS_MAX = 12;
export const EXCLUSION_CHECK_MAX_TOKENS = 32000;
export const ANSWER_LANGUAGE_MAX_TOKENS = 32000;
// A question shorter than this, in letters, says too little about its script to second-guess the answer's.
export const ANSWER_SCRIPT_MIN_QUESTION_LETTERS = 12;
export const ANSWER_SCRIPT_MIN_SHARE = 0.1;
export const ANSWER_FOREIGN_SCRIPT_MAX_SHARE = 0.2;
export const ANSWER_QUESTION_SCRIPT_MIN_SHARE = 0.3;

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
