export const BLOCKED_EMAIL_ERRORS = {
  invalid: 'Enter a valid email address.',
  self: 'You can’t block your own email.',
  full: 'You’ve blocked as many emails as you can. Unblock one first.',
  already: 'You’ve already blocked this email.',
} as const;

export const BLOCKED_RECIPIENT = (email: string) => `${email} isn’t accepting questions from you.`;
