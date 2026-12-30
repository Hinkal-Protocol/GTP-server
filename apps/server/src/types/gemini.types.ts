import type { DeploymentMode, EvidenceSourceId } from '@gtp/shared';

export interface GeminiFile {
  mimeType: string;
  data: string;
}

// What a call worked on, the things that drive its tokens (e.g. emails read)
export type GeminiDetails = Record<string, number>;

export interface GeminiRequest {
  model: string;
  feature: string;
  max_tokens: number;
  system: string;
  content: string;
  files?: GeminiFile[];
  details?: GeminiDetails;
  temperature?: number;
  json?: boolean;
  schema?: Record<string, unknown>;
}

export interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; finishReason?: string }>;
  // https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/rest/v1/GenerateContentResponse#UsageMetadata
  usageMetadata?: {
    promptTokenCount?: number;
    cachedContentTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
}

// Everything the bill is counted from: cached is part of input and billed cheaper, thinking is billed as output
export interface GeminiTokenCounts {
  input: number;
  cached: number;
  output: number;
  thinking: number;
}

export interface GeminiUsageDocument {
  by: string;
  byHash: string;
  feature: string;
  questionId: string | null;
  tokens: GeminiTokenCounts;
  details?: GeminiDetails;
  deployment?: DeploymentMode;
  createdAt: Date;
}

// Calls and token sums for one user, feature or question
export interface GeminiUsageTotals extends GeminiTokenCounts {
  calls: number;
  // Input without cached tokens, the part billed at the input price
  uncachedInput: number;
  inputUsd: number;
  cachedUsd: number;
  outputUsd: number;
  thinkingUsd: number;
  usd: number;
}

export interface GeminiQuestionUsage extends GeminiUsageTotals {
  questionId: string;
  question: string | null;
  connected: EvidenceSourceId[];
  details: GeminiDetails;
  createdAt: Date;
}

export interface GeminiFeatureUsage extends GeminiUsageTotals {
  feature: string;
  questions: GeminiQuestionUsage[];
}

export interface GeminiUserUsage extends GeminiUsageTotals {
  by: string;
  features: GeminiFeatureUsage[];
}
