export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const EMAIL_MAX_LENGTH = 254;

export const MAX_RECIPIENTS = 5;
export const CHAT_TITLE_MAX_LENGTH = 60;

export const EMAIL_CODE_LENGTH = 6;
export const EMAIL_CODE_PATTERN = new RegExp(`^\\d{${EMAIL_CODE_LENGTH}}$`);

export const EMAIL_CODE_OUTCOME = {
  verified: 'verified',
  wrong: 'wrong',
  expired: 'expired',
  missing: 'missing',
  locked: 'locked',
} as const;
