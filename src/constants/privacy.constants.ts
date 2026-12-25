export const CONFIDENTIAL_TOPIC =
  /\b(vulnerabilit(?:y|ies)|exploit(?:s|ed)?|security (?:issue|flaw|hole|bug|incident)s?|zero[- ]day|CVE-\d+|leak(?:ed)? (?:keys?|credentials?|secrets?)|private key|seed phrase)\b/i;

export const BREACH = /\bbreach(?:es|ed)?\b/i;
export const AGREEMENT = /\b(?:contract|agreement)s?\b/i;
export const SECURITY_CONTEXT =
  /\b(?:security|hack|attack|malware|phishing|password|encrypt|system|server|network|database|data|access)/i;

export const SECRET_TOPIC =
  /\b(leak(?:ed)? (?:keys?|credentials?|secrets?)|private keys?|seed phrases?|recovery phrases?|mnemonics?|passwords?|api keys?|access tokens?)\b/i;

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

export const PHONE_LIKE = /\+?\d[\d\s().-]{7,}\d/g;
export const DIGIT_RUN = /\d+/g;
