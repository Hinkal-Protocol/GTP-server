import type { EvidenceFile } from '@gtp/shared';

export type WorkItemDirection = 'authored' | 'received';

export type WorkItemKind = 'email' | 'issue' | 'repository' | 'message' | 'document' | 'meeting';

export type WorkItemProvider = 'google' | 'github' | 'slack' | 'granola';

export interface WorkItem {
  id: string;
  provider: WorkItemProvider;
  kind: WorkItemKind;
  direction: WorkItemDirection;
  title: string;
  body: string;
  participants: string[];
  to?: string[];
  cc?: string[];
  groupMembers?: string[];
  outsideAuthor?: boolean;
  at: string;
  url: string | null;
  thread?: string;
  conversation?: string;
  file?: EvidenceFile;
  notAttended?: boolean;
}
