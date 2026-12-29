export const GCP_PROJECT = 'global-trust-protocol';
export const GEMINI_ENDPOINT = `https://aiplatform.googleapis.com/v1/projects/${GCP_PROJECT}/locations/global/publishers/google/models`;
export const GEMINI_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
export const GEMINI_MODEL = 'gemini-3.8-flash';
export const GEMINI_RETRIES = 2;
export const GEMINI_RETRY_WAIT_MS = 2_000;
export const GEMINI_TEMPERATURE = 0;
export const GEMINI_RETRY_TEMPERATURE = 0.2;
// max_tokens budgets are sized for plain answers; thinking tokens count against maxOutputTokens
export const GEMINI_THINKING_LEVEL = 'LOW';
export const GEMINI_THINKING_TOKENS = 4096;
export const GEMINI_OUTPUT_TOKENS_LIMIT = 65_536;

export const GEMINI_TOKEN_KEYS = ['input', 'cached', 'output', 'thinking'] as const;
export const TOKENS_PER_MILLION = 1_000_000;
export const MIN_CHARS_PER_TOKEN = 1;
export const GEMINI_USD_KEYS = ['inputUsd', 'cachedUsd', 'outputUsd', 'thinkingUsd', 'usd'] as const;
// USD per 1M tokens for GEMINI_MODEL, newest first, each applying to calls made from its date: https://cloud.google.com/model-garden/pricing
export const GEMINI_USD_PER_MILLION = [
  { from: new Date('2027-01-01T00:00:00Z'), input: 1.5, cached: 0.15, output: 7.5 },
  { from: new Date(0), input: 0.75, cached: 0.075, output: 3.75 },
] as const;
