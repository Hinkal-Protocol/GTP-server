import { DEPLOYMENT_MODE, DEPLOYMENT_MODES } from '@gtp/shared';
import { MILLISECONDS_PER_SECOND } from './time.constants';

export const BASE_URL = `/${process.env.BASE_URL ?? ''}`;
export const ADMIN_PATH_PREFIX = `${BASE_URL.replace(/\/$/, '')}/admin/`;
export const SECURITY_EVENTS_PATH = `${BASE_URL.replace(/\/$/, '')}/session/security-events`;
export const SAFE_HTTP_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];
export const CORS_PREFLIGHT_MAX_AGE_SECONDS = 7200; // 2 h

export const JSON_BODY_LIMIT = '256kb';
export const EVIDENCE_SELECTION_BODY_LIMIT = '10mb';
export const PROOF_CHUNK_BODY_LIMIT = '64mb';
export const ANALYZE_BODY_LIMIT = '32mb';
export const UNDERSTAND_BODY_LIMIT = '14mb';
export const REQUEST_FILES_BODY_LIMIT = '14mb';
export const SECURITY_EVENT_BODY_LIMIT = '16kb';

export const MONGO_SERVER_SELECTION_TIMEOUT_SECONDS = 10;
export const MONGO_SERVER_SELECTION_TIMEOUT_MS = MONGO_SERVER_SELECTION_TIMEOUT_SECONDS * MILLISECONDS_PER_SECOND;

export const MONGO_CONNECTION_OPTIONS = {
  serverSelectionTimeoutMS: MONGO_SERVER_SELECTION_TIMEOUT_MS,
  ...(DEPLOYMENT_MODE !== DEPLOYMENT_MODES.development && { tls: true }),
};

export const HSTS_HEADER = 'max-age=31536000; includeSubDomains';

export const MONGO_DUPLICATE_KEY = 11000;
export const MONGO_UNREACHABLE_PATTERN = /querySrv|ENOTFOUND|ECONNREFUSED|ServerSelection/;

export const PING_RESPONSE = {
  status: 'success',
  message: 'server is on',
} as const;

export const MONGO_UNREACHABLE_HINT =
  'Could not reach MongoDB at the DB_URI in server/.env.\n' +
  '  - Local: run `docker compose up -d` in server/, and use mongodb://127.0.0.1:27017/gtp\n' +
  '  - Atlas: use your own cluster, and add this machine under Network Access';

export const INIT_FAILED = 'Problem on init:';

export const UNKNOWN_ERROR = 'unknown error';
export const SERVER_LISTENING = 'Listening on port';
