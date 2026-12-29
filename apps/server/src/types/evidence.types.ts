import type { EVENT_BEARINGS, EVENT_ORIGINATORS, EVENT_TYPES } from '@/constants';
import type {
  EvidenceFile,
  EvidenceItem,
  EvidenceSourceId,
  GithubCommit,
  GithubFound,
  GithubOwnedRepository,
  GithubPullReviews,
  GithubRepository,
  GmailFilePart,
  GranolaMeetingNote,
  SlackConversation,
  SlackFile,
  SlackPerson,
  SlackSearchedFile,
  SlackSharedFile,
} from '@gtp/shared';

export interface EvidenceProvenance {
  source: EvidenceSourceId;
  source_account: string;
  timestamp: string;
  content_hash: string;
}

export interface SenderSignals {
  address: string;
  domain: string;
  personal: boolean;
  internal: boolean;
  slackTitle?: string;
}

export interface RoleClaim {
  item: string;
  title: string;
  organization: string | null;
  date: string;
}

export interface WorkPeriod {
  title: string;
  organization: string | null;
  domain: string | null;
  from: string | null;
  to: string | null;
}

export interface WorkHistoryReader {
  list: string[];
  title: string[][];
  organization: string[][];
  domain: string[][];
  from: string[][];
  to: string[][];
}

export interface PublicProfile {
  title: string | null;
  company: string | null;
  companyDomain: string | null;
  history: WorkPeriod[];
}

export type PersonCheckStatus = 'found' | 'not_found';

export interface PersonCheck {
  status: PersonCheckStatus;
  profile: PublicProfile | null;
  checkedAt: Date;
}

export interface SenderProfile extends SenderSignals {
  claims: RoleClaim[];
  mails: number;
  firstSeen: string;
  lastSeen: string;
  months: Set<string>;
}

export type SenderList = Map<string, SenderProfile>;

export interface StatedRole {
  title: string;
  organization: string | null;
  from: string;
  to: string;
  mails: number;
}

export interface Workplaces {
  companies: (string | null)[];
  subjectDomain: string;
}

export interface PersonRole {
  title: string;
  organization: string | null;
  from: string | null;
  to: string | null;
  replaces?: string[];
}

export interface SenderView {
  domain: string;
  personal_address: boolean;
  same_domain_as_subject: boolean;
  mails: number;
  first_seen: string;
  last_seen: string;
  stated_roles: StatedRole[];
  slack_title?: string;
}

export interface ParticipantDomain {
  domain: string;
  personal_address: boolean;
  same_domain_as_subject: boolean;
}

export interface RawEvidenceItem {
  id: string;
  provenance: EvidenceProvenance;
  thread?: string;
  conversation?: string;
  file?: EvidenceFile;
  sender?: SenderSignals;
  recipient?: SenderSignals;
  contacts?: SenderSignals[];
  participantDomains?: ParticipantDomain[];
  notAttended?: boolean;
  outsideAuthor?: boolean;
  content: {
    subject?: string;
    body: string;
    from?: string;
    to?: string[];
    cc?: string[];
    participants?: string[];
    date: string;
  };
}

export type EvidenceEventType = (typeof EVENT_TYPES)[number];

export type EventBearing = (typeof EVENT_BEARINGS)[number];

export type EventOriginator = (typeof EVENT_ORIGINATORS)[number];

export interface SlackSourceProfile {
  source: 'slack';
  workspace: string;
  oldest_conversation_opened: string | null;
  channels: number;
  direct_messages: number;
  people_in_messages: number;
  messages_from: string | null;
  messages_to: string | null;
}

export interface GranolaSourceProfile {
  source: 'granola';
  meetings_read: number;
  first_meeting: string | null;
  last_meeting: string | null;
  recorded_by_subject: number;
  shared_with_subject: number;
  subject_not_in_meeting: number;
  other_people: number;
  other_people_on_personal_addresses: number;
  other_organisation_domains: number;
}

export type SourceProfile = SlackSourceProfile | GranolaSourceProfile;

export interface EvidenceCoverage {
  items_read: number;
  by_source: Record<string, number>;
  period: { start: string; end: string } | null;
  sources?: SourceProfile[];
}

export interface EvidenceEvent {
  id: string;
  subject_id: string;
  counterparty_id: string | null;
  counterparty_role: string | null;
  counterparty_organization?: string | null;
  organization_shown_by?: string | null;
  direction: 'inbound' | 'outbound';
  event_type: EvidenceEventType;
  topic: string | null;
  role: string | null;
  organization: string | null;
  start_date: string | null;
  end_date: string | null;
  timestamp: string;
  confidence: number;
  rationale: string | null;
  source_item?: string | null;
  quote?: string | null;
  subject_line?: string | null;
  originator?: EventOriginator | null;
  establishes?: string | null;
  item?: string | null;
  bearing?: EventBearing;
  sender_address?: string | null;
  counterparty_is_sender?: boolean;
  shared_link?: boolean;
  to_group?: boolean;
  outside_author?: boolean;
  sender?: SenderView | null;
  source_commitment: string;
  source: EvidenceSourceId;
  corroboration_count: number;
}

export interface SlackDownload {
  url: string;
  data: string;
}

export interface EvidenceStore {
  seen: Set<string>;
  selfNames: Set<string>;
  gmail: {
    mailboxes: Set<string>;
    items: Map<string, EvidenceItem>;
    messages: Map<string, { item: EvidenceItem; files: GmailFilePart[] }>;
    attachments: Array<{ messageId: string; attachmentId: string; data: string }>;
  };
  github: {
    touched: boolean;
    login: string | null;
    found: GithubFound[];
    foundKeys: Set<string>;
    repositories: Map<string, GithubRepository>;
    owned: Map<string, GithubOwnedRepository>;
    collaborations: Map<string, GithubOwnedRepository>;
    commits: Map<string, GithubCommit[]>;
    commitsCapped: Set<string>;
    reviews: Map<string, GithubPullReviews>;
  };
  slack: {
    touched: boolean;
    userId: string | null;
    teamId: string | null;
    teamName: string | null;
    firstOwnMs: number | null;
    conversations: Map<string, SlackConversation>;
    items: Map<string, EvidenceItem>;
    texts: Map<string, { text: string; user?: string }>;
    parentOf: Map<string, string>;
    people: Map<string, SlackPerson>;
    members: Map<string, string[]>;
    files: Map<string, SlackSharedFile>;
    fileInfos: Map<string, SlackFile>;
    searchedFiles: Map<string, SlackSearchedFile>;
    downloads: SlackDownload[];
  };
  granola: {
    touched: boolean;
    email: string | null;
    freePlan: boolean;
    meetings: Map<string, GranolaMeetingNote>;
    transcripts: Map<string, string>;
  };
}

export interface TregEnrichResponse {
  output?: {
    full_name?: unknown;
    title?: unknown;
    company?: unknown;
    company_domain?: unknown;
  } | null;
  raw?: unknown;
  _treg?: {
    served_by?: unknown;
  } | null;
}
