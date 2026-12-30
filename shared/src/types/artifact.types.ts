import type { EvidenceSourceId } from './evidence.types';
import type { CheckDepth } from './request.types';

export interface ArtifactReason {
  finding: string;
  source: EvidenceSourceId;
  label?: string;
}

export interface ArtifactAccount {
  source: EvidenceSourceId;
  name: string;
}

export interface ArtifactDisclosure {
  sources_used?: EvidenceSourceId[];
  sources_unread?: EvidenceSourceId[];
  granola_history_days?: number;
  depth?: CheckDepth;
  excluded?: string;
  hidden?: boolean;
  accounts?: ArtifactAccount[];
  summary: string;
  reasons?: ArtifactReason[];
}

export interface VerificationArtifact {
  disclosure: ArtifactDisclosure;
  timestamp: string;
}
