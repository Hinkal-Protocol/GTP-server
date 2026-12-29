export const SECRET_TOPIC = /\bleak(?:ed)? (?:keys?|credentials?|secrets?)\b/i;

const SECRET_LABEL = '(?<![a-z])(?:password|passcode|passphrase|(?:api|private|secret)[ _-]?key|access[ _-]?token)s?';
const SECRET_OWNER = '(?:\\s+(?:for|to|on|of)(?:\\s+[^\\s:=]+){1,4}?)?';
const PHRASE_LABEL = '\\b(?:(?:seed|recovery|backup|secret)[ -](?:phrase|word)|mnemonic)s?\\b';
const PHRASE_WORD =
  '(?:\\d{1,2}[.):]?\\s*)?\\b(?!(?:the|and|for|are|was|were|has|have|had|not|but|from|into|its|their|which)\\b)[a-z]{3,8}\\b';
const PHRASE_WORDS = `(?:${PHRASE_WORD}[\\s,]+){11}${PHRASE_WORD}`;

export const SECRET_VALUES: RegExp[] = [
  new RegExp(
    `${SECRET_LABEL}${SECRET_OWNER}\\s*(?:[:=]|\\b(?:is|are|was)\\b(?:\\s+now\\b)?)\\s*["'“‘\`]?(?!\\d+-[a-z]+\\b)(?=\\S*\\d)[^\\s"'”’\`]{6,}`,
    'i',
  ),
  new RegExp(`${SECRET_LABEL}${SECRET_OWNER}\\s*(?:[:=]|\\b(?:is|are|was)\\b)\\s*["“\`][^\\s"”\`]{4,}["”\`]`, 'i'),
  /(?<![a-z])pass(?:word|code|phrase)s?\s*[:=]\s*[^\s.,;]{4,}[.,;]?$/im,
  new RegExp(
    `${PHRASE_LABEL}${SECRET_OWNER}\\s*(?:[:=]|\\b(?:is|are|was)\\b(?:\\s+now\\b)?\\s*:?)\\s*["'“‘\`]?${PHRASE_WORDS}`,
    'i',
  ),
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

export const MIN_PHONE_DIGITS = 9;

// Contact details are rewritten in place: an address becomes "a <domain> address", a link "a link", and one standing
// alone in brackets, like "Jane Roe <jane@acme.com>", is dropped.
export const EMAIL_ADDRESS = /[\w.+-]+@([\w-]+(?:\.[\w-]+)+)/g;
export const WEB_LINK = /\bhttps?:\/\/[^\s)>\]]+|\bwww\.[^\s)>\]]+/gi;
export const SUBJECT_PLACEHOLDER = /\bSUBJECT(?:_NAME)?\b/g;
export const SUBJECT_FALLBACK = 'the person';
export const SENTENCE_START = /(?:^|[.!?:]\s+|\n\s*)$/;
export const BRACKETED_CONTACT =
  /\s*[(<[]\s*(?:[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/[^\s)>\]]+|www\.[^\s)>\]]+)\s*[)>\]]/gi;

// A sentence holding a secret is dropped whole, as no rewrite says it safely: a wallet address, or a key or token, which
// always has a long run of mixed letters and digits. Names like "add-relayer-retries-v2" have no such run and are kept.
export const SECRETS: RegExp[] = [
  /\b0x[a-fA-F0-9]{16,}\b/,
  /(?=[A-Za-z0-9]{16,})(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{16,}/,
];
export const LONG_RUN = /[A-Za-z0-9]{16,}/g;
export const CODE_NAME =
  /^(?=\D*\d{1,4}\D*$)(?=.*?(?:[A-Z](?=[a-z]*[aeiouy])[a-z]{3,}){2})[a-z]*(?:[A-Z]{1,6}[a-z]{2,}|\d+[a-z]*|[A-Z]{1,6}(?=\d|$))+$/;

export const PHONE_LIKE = /\+?\d[\d\s().-]{7,}\d/g;
export const DIGIT_RUN = /\d+/g;
export const CVE_ID = /\bCVE-\d{4}-\d{4,}\b/gi;
