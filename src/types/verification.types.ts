import type { EvidenceEvent } from './evidence.types';
import type { PolicyResult } from './policy.types';

export interface Analysis {
  requestId: string | null;
  events: EvidenceEvent[];
  itemsAnalyzed: number;
  usedFallback: boolean;
  result: PolicyResult | null;
}

export interface ExtractionResult {
  events: EvidenceEvent[];
  usedFallback: boolean;
  itemsAnalyzed: number;
}

export interface CompiledQuestion {
  secret?: boolean;
  readable?: boolean;
  question?: string;
  answerWith?: string;
}
