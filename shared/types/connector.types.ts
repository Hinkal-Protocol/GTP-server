// Every account a GTP user can read from, by the id the web app and the API share.
export enum AccountId {
  Gmail = 'gmail',
  Slack = 'slack',
  Github = 'github',
  Granola = 'granola',
}

// One piece of evidence, derived from a proven response from Gmail, GitHub, Slack or Granola.
export interface EvidenceItem {
  id: string;
  provider: 'gmail' | 'github' | 'slack' | 'granola';
  kind: 'email' | 'issue' | 'repository' | 'message' | 'meeting';
  direction: 'authored' | 'received';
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

export interface EvidenceFile {
  name: string;
  mimeType: string;
  data: string;
}

export interface GmailHeader {
  id: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
}

export interface GmailHeadersInput {
  headers: GmailHeader[];
}

export interface GmailQueriesResponse {
  queries: string[];
}

export interface GmailPickResponse {
  ids: string[];
}

export interface GranolaMeeting {
  id: string;
  title: string;
  date: string;
  people: string;
  summary: string;
}

export interface GranolaMeetingsInput {
  meetings: GranolaMeeting[];
}

export interface GoogleSignInInput {
  credential: string;
}
