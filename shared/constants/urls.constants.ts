import { DEPLOYMENT_MODE, DEPLOYMENT_MODES, type DeploymentMode } from './deployment.constants';

const WEB_ORIGINS: Record<DeploymentMode, string> = {
  [DEPLOYMENT_MODES.development]: 'http://localhost:4200',
  [DEPLOYMENT_MODES.staging]: 'https://staging.askgtp.com',
  [DEPLOYMENT_MODES.production]: 'https://askgtp.com',
};

export const SERVER_URLS: Record<DeploymentMode, string> = {
  [DEPLOYMENT_MODES.development]: 'http://localhost:7090',
  [DEPLOYMENT_MODES.staging]: 'https://api-staging.askgtp.com',
  [DEPLOYMENT_MODES.production]: 'https://api.askgtp.com',
};

export const WEB_ORIGIN = WEB_ORIGINS[DEPLOYMENT_MODE];
export const SETTINGS_QUERY_PARAM = 'settings';
export const PRODUCTION_WEB_ORIGIN = WEB_ORIGINS[DEPLOYMENT_MODES.production];
export const STAGING_WEB_ORIGIN = WEB_ORIGINS[DEPLOYMENT_MODES.staging];
export const SERVER_URL = SERVER_URLS[DEPLOYMENT_MODE];

// Staging also accepts the local web app, so it can be developed against the staging API.
export const ALLOWED_WEB_ORIGINS: readonly string[] =
  DEPLOYMENT_MODE === DEPLOYMENT_MODES.staging ? [WEB_ORIGIN, WEB_ORIGINS.development] : [WEB_ORIGIN];
