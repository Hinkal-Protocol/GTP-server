import type { WorkItem } from '@/types';
import type { EvidenceSourceId } from '@gtp/shared';

export const BODY_MAX_LENGTH = 7000;

export const EVENT_TYPES = [
  'EMPLOYMENT',
  'PROFESSIONAL_ACTIVITY',
  'INTRODUCTION',
  'VALUE_CREATED',
  'REQUEST',
  'COMMITMENT',
  'COMMITMENT_FULFILLED',
  'PAYMENT',
  'PURCHASE',
  'EDUCATION',
  'CREDENTIAL',
  'INCOME',
  'INSTITUTIONAL_RELATIONSHIP',
  'LEADERSHIP',
  'FEEDBACK',
  'OUTCOME',
  'CONDUCT',
  'AFFILIATION',
  'SKILL',
  'LOCATION',
  'INTERACTION',
] as const;

export const EVENT_BEARINGS = ['supports', 'contradicts', 'context'] as const;
export const EVENT_ORIGINATORS = ['subject', 'person', 'system'] as const;
export const TYPED_MESSAGE_SOURCES: EvidenceSourceId[] = ['gmail', 'slack'];
export const QUOTE_MATCH_LENGTH = 40;
export const QUOTE_MATCH_MIN_LENGTH = 8;
export const NAME_TOKEN_MIN_LENGTH = 3;

// Senders that are company systems rather than people: payroll, HR, billing, notifications, bots.
export const AUTOMATED_SENDER =
  /(^|[^a-z])(no-?reply|do-?not-?reply|notifications?|notify|mailer|mailer-daemon|alerts?|payroll|billing|invoices?|receipts?|hr|bot)([^a-z]|$)|\[bot\]/i;

export const EVIDENCE_SOURCE_IDS: Record<WorkItem['provider'], EvidenceSourceId> = {
  google: 'gmail',
  github: 'github',
  slack: 'slack',
  granola: 'granola',
};

export const EXTRACTION_BATCH_SIZE = 20;
export const EXTRACTION_GROUP_MAX = 40;
// One PDF or image per call, so an unreadable one (encrypted, broken) fails alone.
export const EXTRACTION_FILE_BATCH_SIZE = 1;
export const EXTRACTION_CONCURRENCY = 12;
export const EXTRACTION_MAX_TOKENS = 64000;

export const EVENT_ID_LENGTH = 32;
export const HEURISTIC_CONFIDENCE = 0.62;
export const DEFAULT_EXTRACTED_CONFIDENCE = 0.5;
export const CORROBORATION_LIFT = 0.35;

export const SELF_NAMES_MAX = 10;
export const SELF_NAME_MAX_LENGTH = 80;
export const ATTACHMENTS_MAX = 40;
// Raw attachments ride inside the sealed evidence, which must stay well under the host's 32 MiB request size limit.
export const ATTACHMENT_BYTES_MAX = 8_000_000;
export const ATTACHMENT_TEXT_MAX = 30_000;
export const ATTACHMENT_TEXT_CHUNK = 6_000;
export const ATTACHMENT_PARSE_CONCURRENCY = 4;

// The usage detail an item read from each source counts toward
export const EXTRACTION_READ_DETAIL: Record<EvidenceSourceId, string> = {
  gmail: 'emails',
  slack: 'slackMessages',
  github: 'githubItems',
  granola: 'meetings',
};

export const ATTACHMENT_ID_MARK = '#file-';

export const PERSONAL_EMAIL_DOMAINS = new Set([
  '126.com',
  '163.com',
  'aol.com',
  'bk.ru',
  'fastmail.com',
  'gmail.com',
  'gmx.com',
  'gmx.de',
  'gmx.net',
  'googlemail.com',
  'hey.com',
  'hotmail.co.uk',
  'hotmail.com',
  'icloud.com',
  'inbox.ru',
  'list.ru',
  'live.com',
  'mac.com',
  'mail.com',
  'mail.ru',
  'me.com',
  'msn.com',
  'outlook.com',
  'pm.me',
  'proton.me',
  'protonmail.com',
  'qq.com',
  'tuta.io',
  'tutanota.com',
  'web.de',
  'yahoo.co.uk',
  'yahoo.com',
  'yandex.com',
  'yandex.ru',
  'ymail.com',
  'zoho.com',
]);

export const SECOND_LEVEL_SUFFIX = /^(?:ac|co|com|edu|gov|ltd|net|org|plc)\.[a-z]{2}$/;
export const GROUP_DOMAINS_SHOWN_BY = 'the email domain of everyone in the group';
export const STATED_ROLES_MAX = 5;
export const ROLE_TEXT_MAX = 80;
export const SLACK_TITLE_LIKE = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}.,'&/+_-]*(?: [\p{L}\p{M}\p{N}.,'&/+_-]+){0,5}$/u;
