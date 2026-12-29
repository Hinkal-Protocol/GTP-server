import { MAX_SIGNED_IN_ACCOUNTS } from '@gtp/shared';

export const ERROR_MESSAGES = {
  unexpected: 'Something went wrong. Try again.',
  signInRequired: 'Sign in first',
  requestNotFound: 'Request not found',
  alreadyAnswered: 'This request has already been answered',
  addressedToSomeoneElse: 'This request was addressed to someone else',
  signInFailed: 'Could not complete sign-in.',
  tooManyAccounts: `You can be signed in to up to ${MAX_SIGNED_IN_ACCOUNTS} accounts. Sign out of one to add another.`,
  foreignOrigin: 'This request did not come from GTP.',
  tooManySignIns: 'Too many sign-in attempts. Try again shortly.',
  notFound: 'Not found',
} as const;
