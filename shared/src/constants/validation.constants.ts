export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const NON_GOOGLE_EMAIL_PATTERN =
  /@(?:(?:gmx|hotmail|outlook|yahoo|yandex)(?:\.[a-z]{2,3}){1,2}|(?:126|163|aol|fastmail|hey|icloud|live|mac|mail|me|msn|protonmail|qq|rocketmail|tutanota|ymail|zoho)\.com|(?:bk|inbox|internet|list|mail|rambler|ya)\.ru|(?:pm|proton)\.me|tuta\.(?:com|io)|web\.de)$/i;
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
