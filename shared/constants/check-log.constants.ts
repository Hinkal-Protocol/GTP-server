import type { GranolaTool } from '../types/granola.types';

export const CHECK_LOG_EVENTS = [
  'callFailed',
  'list',
  'meetings',
  'overviews',
  'pick',
  'read',
  'retry',
  'scan',
  'sourceUnread',
  'transcript',
  'upload',
] as const;

export const CHECK_LOG_FIELDS = [
  'asked',
  'attempt',
  'call',
  'chars',
  'chosen',
  'filler',
  'found',
  'freePlan',
  'gmailProofs',
  'granolaProofs',
  'lastAttempt',
  'listed',
  'meetingProofs',
  'morePages',
  'outOfTime',
  'overviews',
  'parseFailed',
  'picked',
  'proofs',
  'proofTimedOut',
  'proven',
  'proving',
  'rateLimited',
  'read',
  'readingMs',
  'sampled',
  'slackProofs',
  'source',
  'status',
  'toolError',
  'transcriptsAsked',
  'transcriptsProven',
  'unreadable',
] as const;

export const CHECK_LOG_CALLS: readonly GranolaTool[] = [
  'get_account_info',
  'list_meetings',
  'get_meetings',
  'get_meeting_transcript',
  'sign_out',
];

export const CHECK_LOG_MAX_ENTRIES = 500;
