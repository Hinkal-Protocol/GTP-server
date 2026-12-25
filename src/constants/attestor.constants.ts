import { SLACK_FILES_HOST, SLACK_FILES_ORIGIN_HOST } from '@gtp/shared';
import { MILLISECONDS_PER_SECOND } from './time.constants';

export const ATTESTOR_PATH = '/attest';
export const TLS_PORT = 443;

// Proven fetches may go only to GTP's four sources; the relay only carries Granola's token exchange.
export const ATTEST_HOSTS = [
  'gmail.googleapis.com',
  'api.github.com',
  'slack.com',
  SLACK_FILES_HOST,
  SLACK_FILES_ORIGIN_HOST,
  'mcp.granola.ai',
];
export const ATTEST_BASE64_BODY_HOSTS = [SLACK_FILES_HOST, SLACK_FILES_ORIGIN_HOST];
export const RELAY_HOSTS = ['mcp-auth.granola.ai'];

export const ATTESTOR_CONNECT_TIMEOUT_MS = 10 * MILLISECONDS_PER_SECOND;
export const ATTESTOR_LIFETIME_MS = 120 * MILLISECONDS_PER_SECOND;
export const ATTESTOR_IDLE_MS = 30 * MILLISECONDS_PER_SECOND;
// The browser starts TLS without waiting for the source connection; its first bytes wait here, never more than this.
export const ATTESTOR_MAX_PENDING_BYTES = 64 * 1024;
export const ATTESTOR_MAX_BYTES = 40 * 1024 * 1024;
export const ATTESTOR_MAX_MESSAGE_BYTES = 1024 * 1024;
// Twice the browser's PROOF_CONCURRENCY, so a full pool still leaves room for a relay or a reconnect.
export const ATTESTOR_MAX_SOCKETS_PER_USER = 40;
// A token never needs more; a cap keeps the hidden part from carrying a second request or many extra headers.
export const ATTESTOR_MAX_HIDDEN_BYTES = 4096;
export const ATTESTOR_SECRET_PREFIX = '\r\nAuthorization: Bearer ';

export const ATTESTOR_ERRORS = {
  badMessage: 'bad-message',
  hostNotAllowed: 'host-not-allowed',
  unreachable: 'unreachable',
  tooLarge: 'too-large',
  timedOut: 'timed-out',
  notTls13: 'not-tls13',
  badHandshake: 'bad-handshake',
  badCertificate: 'bad-certificate',
  badRecord: 'bad-record',
  badRequest: 'bad-request',
  badResponse: 'bad-response',
  incomplete: 'incomplete',
  status: 'status',
} as const;
