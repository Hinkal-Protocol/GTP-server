export const SECRET_TOPIC = /\bleak(?:ed)? (?:keys?|credentials?|secrets?)\b/i;

const SECRET_LABEL =
  '(?<![a-z])(?:password|passcode|passphrase|(?:api|private|secret)[ _-]?key|secret[ _-]?access[ _-]?key|access[ _-]?token)s?';
const SECRET_OWNER = '(?:\\s+(?:for|to|on|of)(?:\\s+[^\\s:=]+){1,4}?)?';
const PHRASE_LABEL = '\\b(?:(?:seed|recovery|backup|secret)[ -](?:phrase|word)|mnemonic)s?\\b';
const PHRASE_WORD =
  '(?:\\d{1,2}[.):]?\\s*)?\\b(?!(?:the|and|for|are|was|were|has|have|had|not|but|from|into|its|their|which)\\b)[a-z]{3,8}\\b';
const PHRASE_WORDS = `(?:${PHRASE_WORD}[\\s,]+){11}${PHRASE_WORD}`;

const TEST_RESULT =
  '(?:(?:v|ios|ipados|macos|android|windows|chrome|safari|firefox|edge|node)?\\d+(?:\\.\\d+)+|[\\w./-]+\\.(?:test|spec)\\.[jt]sx?)[.,;)]*(?=\\s|$)';

// "pw" also means "per week", and a "boarding pass: AB12345" is no password.
const SHORT_LABEL = [
  `(?<!(?:[a-z]|[£$€]\\s?[\\d.,]+\\s*|\\b(?:hours?|hrs?)\\s+))pwd?(?:${SECRET_OWNER}\\s*(?:[:=]|\\b(?:is|are|was)\\b(?:\\s+now\\b)?)|\\s)`,
  `(?<![a-z]\\s*)pass\\s*[:=](?!\\s*${TEST_RESULT})`,
  '(?<=(?:\\b(?:user(?:name)?|login)\\b\\s*[:=]?(?:\\s*\\S+)?|\\S@\\S+|\\baddress)\\s+)pass\\s*[:=]',
].join('|');

export const SECRET_VALUES: RegExp[] = [
  new RegExp(
    `${SECRET_LABEL}${SECRET_OWNER}\\s*(?:[:=]|\\b(?:is|are|was)\\b(?:\\s+now\\b)?)\\s*["'“‘\`]?(?!\\d+-[a-z]+\\b)(?=\\S*\\d)[^\\s"'”’\`]{6,}`,
    'i',
  ),
  new RegExp(`${SECRET_LABEL}${SECRET_OWNER}\\s*(?:[:=]|\\b(?:is|are|was)\\b)\\s*["“\`][^\\s"”\`]{4,}["”\`]`, 'i'),
  /(?<![a-z])pass(?:word|code|phrase)s?\s*[:=]\s*[^\s.,;]{4,}[.,;]?$/im,
  new RegExp(
    `(?:${SHORT_LABEL})\\s*["'“‘\`]?(?![/~.$]|\\d+-[a-z]+\\b|tests?[/_a-z])(?=\\S*\\d)(?=\\S*[a-z])[^\\s"'”’\`]{6,}`,
    'i',
  ),
  new RegExp(
    `${PHRASE_LABEL}${SECRET_OWNER}\\s*(?:[:=]|\\b(?:is|are|was)\\b(?:\\s+now\\b)?\\s*:?)\\s*["'“‘\`]?${PHRASE_WORDS}`,
    'i',
  ),
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

const PACKAGE_VERSION = 'v?\\d+(?:\\.(?:\\d+|x)){1,2}(?:[-+][\\w-]+(?:\\.\\d+)*)?(?![\\w-]|\\.\\w)';
const ADDRESS_START = `[\\w.+-]+@(?!${PACKAGE_VERSION})`;
const ADDRESS_DOMAIN = '[\\w-]+(?:\\.[\\w-]+)+';

// Contact details are rewritten in place: an address becomes "a <domain> address", a link "a link", and one standing
// alone in brackets, like "Jane Roe <jane@acme.com>", is dropped.
export const EMAIL_ADDRESS = new RegExp(`${ADDRESS_START}(${ADDRESS_DOMAIN})`, 'g');
export const WEB_LINK = /\bhttps?:\/\/[^\s)>\]]+|\bwww\.[^\s)>\]]+/gi;
export const SUBJECT_PLACEHOLDER = /\bSUBJECT(?:_NAME)?\b/g;
export const SUBJECT_FALLBACK = 'the person';
export const SENTENCE_START = /(?:^|[.!?:]\s+|\n\s*)$/;
export const BRACKETED_CONTACT = new RegExp(
  `\\s*[(<[]\\s*(?:${ADDRESS_START}${ADDRESS_DOMAIN}|https?:\\/\\/[^\\s)>\\]]+|www\\.[^\\s)>\\]]+)\\s*[)>\\]]`,
  'gi',
);

// A wallet address, or a key or token, which always has a long run of mixed letters and digits, is hidden in place.
// Names like "add-relayer-retries-v2" have no such run and are kept. An AWS secret key can be split by "/" or "+", so it
// is found by its exact length and a digit inside a word, which a list like "React/Node/Postgres15" doesn't have.
export const SECRETS: RegExp[] = [
  /\b0x[a-fA-F0-9]{16,}\b/,
  /(?=[A-Za-z0-9]{16,})(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{16,}/,
  /(?<![\w+/.-])(?=[a-z\d+/]*[A-Z])(?=[A-Z\d+/]*[a-z])(?=[A-Za-z\d+/]*\d[A-Za-z])[A-Za-z\d+/]{40}(?!\.?[\w+/-])/,
];
export const LONG_RUN = /[A-Za-z0-9]{16,}/g;
export const CODE_NAME =
  /^(?=\D*\d{1,4}\D*$)(?=.*?(?:[A-Z](?=[a-z]*[aeiouy])[a-z]{3,}){2})[a-z]*(?:[A-Z]{1,6}[a-z]{2,}|\d+[a-z]*|[A-Z]{1,6}(?=\d|$))+$/;

export const CODE_TOKEN = /[^\s"'“”‘’`()<>[\]{},;—–]+/g;
export const TOKEN_END = /[.!?:]+$/;
export const ADDRESS_NAME = /^[a-z]+(?:[._+-][a-z]+)*\d{0,4}(?=@)/i;

// Only the part of a link holding a code is hidden. A link with a login in it is hidden whole.
export const LINK_START = /^(?:https?:\/\/|www\.)(?![^/]*@)/i;
export const LINK_PARTS = /(?<=[?#]).+|[^/?#]+/g;

export const CARD_SHAPES: RegExp[] = [
  '\\d{4}([\\s-])\\d{4}\\1\\d{4}\\1\\d{4}\\1\\d{1,3}',
  '\\d{4}([\\s-])\\d{4}\\1\\d{4}\\1\\d{1,4}',
  '\\d{4}([\\s-])\\d{6}\\1\\d{4,5}',
  '\\d{13,19}',
].map((shape) => new RegExp(`(?<![\\w+])(?=2[2-7]|[3-6])${shape}(?!\\w)`, 'g'));

// Country codes with the length of their IBANs, from the IBAN register.
const IBAN_LENGTHS =
  'AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BI27 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DJ27 DK18 DO28 EE20 EG29 ES24 ' +
  'FI18 FK18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HN28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 ' +
  'LI21 LT20 LU20 LV21 LY25 MC27 MD24 ME22 MK19 MN20 MR27 MT31 MU30 NI28 NL18 NO15 OM23 PK24 PL28 PS29 PT25 QA29 RO24 ' +
  'RS22 RU33 SA24 SC31 SD18 SE24 SI19 SK24 SM27 SO23 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20 YE30';
const IBAN_FORMS = IBAN_LENGTHS.split(' ').map(
  (entry) => `${entry.slice(0, 2)}\\d{2}(?:[\\s-]?[A-Z0-9]){${Number(entry.slice(2)) - 4}}`,
);
export const IBAN_SHAPE = new RegExp(`(?<![A-Za-z0-9])(?:${IBAN_FORMS.join('|')})(?![A-Za-z0-9])`, 'g');

export const CVE_ID = /\bCVE-\d{4}-\d{4,}\b/gi;
