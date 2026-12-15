import { MILLISECONDS_PER_HOUR } from './time.constants';

// How long a proof, and evidence sealed from proofs, stays usable.
export const PROOF_MAX_AGE_MS = 2 * MILLISECONDS_PER_HOUR;
export const PROOF_CLOCK_SKEW_S = 120;
export const PROOF_MAX_PER_CHECK = 5_000;

export const PROOF_ERRORS = {
  malformed: 'A proof was not in the expected shape.',
  notVerified: 'A proof could not be verified: it was changed after signing, or was not signed by a trusted attestor.',
  unexpectedRequest: 'A proof was for a request GTP does not accept.',
  notOk: 'A proof recorded a failed response.',
  notYours: 'A proof was made for another account. Start the check again.',
  stale: 'A proof is too old or from the future. Start the check again.',
  sealBroken: 'The checked evidence was changed or belongs to another check. Start the check again.',
} as const;

export const EVIDENCE_ERRORS = {
  nothingProven: 'No evidence has been submitted for this check. Run it again.',
  noSources: 'No account was connected. Add Gmail, GitHub, Slack or Granola and run the check again.',
  githubIdentityFirst: 'GitHub results arrived before the GitHub account was identified.',
  slackIdentityFirst: 'Slack results arrived before the Slack account was identified.',
  slackAccountChanged: 'Slack results came from more than one Slack account.',
  gmailMailboxNotProven: 'A Gmail message came from a mailbox that was not identified first.',
  granolaIdentityFirst: 'Granola results arrived before the Granola account was identified.',
  badResponse: 'A source returned an error or unreadable data.',
  gmailBadResponse: 'Gmail returned an error or unreadable data.',
  githubBadResponse: 'GitHub returned an error or unreadable data.',
  slackBadResponse: 'Slack returned an error or unreadable data.',
  granolaBadResponse: 'Granola returned an error or unreadable data.',
  gmailAccountUnreadable: 'Could not read which Gmail account is connected.',
  gmailMessageUnreadable: 'A Gmail message could not be read.',
  githubAccountUnreadable: 'Could not read which GitHub account is connected.',
  githubSearchNotOwn: 'A GitHub search was not for the connected GitHub account.',
  githubRepositoriesNotOwn: 'A GitHub repository list was not for the connected GitHub account.',
  githubCommitsNotOwn: 'GitHub commits were not from the connected GitHub account or its repositories.',
  slackAccountUnreadable: 'Could not read which Slack account is connected.',
  slackRequestFailed: 'Slack returned an error for one of the requests.',
  granolaAccountUnreadable: 'Could not read the email of the connected Granola account.',
  granolaRequestFailed: 'Granola returned an error for one of the requests.',
  granolaMeetingsUnreadable: 'Granola meeting notes could not be read.',
  granolaAccountMismatch: 'Granola meeting notes belong to a different account than the connected one.',
  granolaTranscriptUnreadable: 'A Granola meeting transcript could not be read.',
} as const;
