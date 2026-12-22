import type { ArtifactDisclosure, CheckDepth } from '@gtp/shared';
import type { AskerIdentity } from './asker.types';
import type { EvidenceCoverage, PersonCheck, SenderList, SenderProfile } from './evidence.types';

export interface PolicyResult {
  disclosure: ArtifactDisclosure;
}

export interface FileReading {
  claims: string[];
  shows: string;
}

export interface JudgeContext {
  asker: AskerIdentity | null;
  coverage: EvidenceCoverage | null;
  prior?: string;
  subjectName?: string;
  purpose?: string;
  claims?: string[];
  shows?: string;
  depth?: CheckDepth;
  exclusions?: string;
  language?: string;
  senders?: SenderList;
  checkPeople?: (people: SenderProfile[]) => Promise<Map<string, PersonCheck>>;
}
