import { DEPLOYMENT_MODE, DEPLOYMENT_MODES, PRODUCTION_WEB_ORIGIN, STAGING_WEB_ORIGIN } from '@gtp/shared';
import { BASE_URL } from './app.constants';
import { MILLISECONDS_PER_MINUTE } from './time.constants';

export const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
export const BREVO_DOI_ENDPOINT = 'https://api.brevo.com/v3/contacts/doubleOptinConfirmation';
export const BREVO_BLOG_LIST_ID = 18;
export const BREVO_BLOG_TEMPLATE_ID = 71;
export const BREVO_WEBHOOK_PATH = `${BASE_URL.replace(/\/$/, '')}/mail/brevo-events`;
export const BREVO_WEBHOOK_TOKEN_HEADER = 'x-gtp-webhook-token';
export const BREVO_ERROR_EVENT = 'error';
export const BREVO_UNDELIVERED_EVENTS = ['hard_bounce', 'soft_bounce', 'invalid_email', 'blocked', BREVO_ERROR_EVENT];
export const BREVO_DELAYED_EVENTS = ['deferred'];
export const BREVO_DELIVERED_EVENT = 'delivered';
export const BREVO_WEBHOOK_REJECTED = 'Invalid Brevo webhook token.';

export const FROM_NAME = 'Global Trust Protocol';
export const FROM_NAME_VIA = (name: string): string => `${name} via GTP`;
export const EMAIL_THREAD_HEADER = 'X-Entity-Ref-ID';

export const MAIL_QUEUED = '[mail] queued';

export const EMAIL_THEME = {
  canvas: '#000000',
  card: '#0b0b0d',
  box: '#1c1b22',
  ink: '#f4f3f7',
  body: '#c4c2cc',
  muted: '#8a8796',
  divider: '#2c2b34',
  rule: '#1f1e25',
  initial: '#34323d',
  outline: '#4a4855',
  button: '#ffffff',
  buttonInk: '#0b0b0d',
  danger: '#e5806e',
  sans: "Barlow, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif",
  heading: "'Apfel Grotezk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif",
  mono: "'SF Mono', Menlo, Consolas, 'Courier New', monospace",
};

export const EMAIL_SANS_FONT_URL = 'https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&display=swap';
const EMAIL_HEADING_FONT_URL =
  'https://cdn.jsdelivr.net/npm/@fontsource/apfel-grotezk@5.3.0/files/apfel-grotezk-latin-400-normal';
export const EMAIL_HEADING_FONT_SOURCES = `url('${EMAIL_HEADING_FONT_URL}.woff2') format('woff2'), url('${EMAIL_HEADING_FONT_URL}.woff') format('woff')`;

const EMAIL_IMAGES_ORIGIN =
  DEPLOYMENT_MODE === DEPLOYMENT_MODES.production ? PRODUCTION_WEB_ORIGIN : STAGING_WEB_ORIGIN;
const EMAIL_IMAGES_URL = `${EMAIL_IMAGES_ORIGIN}/email`;

export const EMAIL_IMAGES = {
  wordmark: `${EMAIL_IMAGES_URL}/wordmark.png`,
  mark: `${EMAIL_IMAGES_URL}/mark.png`,
  cover: `${EMAIL_IMAGES_URL}/cover.gif`,
};

export const EMAIL_SOCIALS = [
  {
    label: 'LinkedIn',
    url: 'https://www.linkedin.com/company/askgtp/',
    icon: `${EMAIL_IMAGES_URL}/linkedin.png`,
  },
  {
    label: 'YouTube',
    url: 'https://www.youtube.com/channel/UC0o-thOwO2MvOWvov9r_gsQ',
    icon: `${EMAIL_IMAGES_URL}/youtube.png`,
  },
  { label: 'Instagram', url: 'https://www.instagram.com/askgtp_/', icon: `${EMAIL_IMAGES_URL}/instagram.png` },
  { label: 'TikTok', url: 'https://www.tiktok.com/@globaltrustprotocol', icon: `${EMAIL_IMAGES_URL}/tiktok.png` },
  { label: 'X', url: 'https://x.com/ask_gtp', icon: `${EMAIL_IMAGES_URL}/x.png` },
];

export const EMAIL_WORDMARK = 'Global Trust Protocol';
export const EMAIL_ABOUT_GTP =
  'On GTP, people ask each other questions. GTP generates verified answers privately, from the accounts each person chooses to connect.';
export const EMAIL_PREHEADER_PAD = '&#847;&zwnj;&nbsp;'.repeat(60);

export const RESERVED_EMAIL_DOMAINS = ['example.com', 'example.net', 'example.org'];
export const RESERVED_EMAIL_TLDS = ['test', 'example', 'invalid', 'localhost', 'local'];
export const MX_LOOKUP_TIMEOUT_MS = 2000;
export const MX_LOOKUP_TRIES = 1;
export const DELIVERABILITY_CACHE_LIMIT = 5000;
export const DELIVERABILITY_MISS_TTL_MS = 5 * MILLISECONDS_PER_MINUTE;

export const UNDELIVERABLE = {
  reserved: (domain: string) => `${domain} is a placeholder domain that can’t receive email. Check the address.`,
  noDomain: (domain: string) => `${domain} doesn’t exist, so nothing can be sent there. Check the spelling.`,
  noMail: (domain: string) => `${domain} isn’t set up to receive email. Check the address.`,
} as const;
