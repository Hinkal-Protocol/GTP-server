export const DEPLOYMENT_MODES = {
  development: 'development',
  staging: 'staging',
  production: 'production',
} as const;

export type DeploymentMode = (typeof DEPLOYMENT_MODES)[keyof typeof DEPLOYMENT_MODES];

const LOCAL_HOST_PREFIXES = ['localhost', '127.', '192.168.'] as const;
const STAGING_HOST_MARKERS = ['staging'] as const;

type RuntimeGlobals = {
  process?: { env?: Record<string, string | undefined> };
  location?: { hostname: string };
};

const isDeploymentMode = (value: string | undefined): value is DeploymentMode =>
  Object.values<string>(DEPLOYMENT_MODES).includes(value ?? '');

const getDeploymentMode = (): DeploymentMode => {
  const { process, location } = globalThis as RuntimeGlobals;

  if (process?.env) {
    const configured = process.env['DEPLOYMENT_MODE'];
    return isDeploymentMode(configured) ? configured : DEPLOYMENT_MODES.production;
  }

  const isLocal = location && LOCAL_HOST_PREFIXES.some((prefix) => location.hostname.startsWith(prefix));
  if (isLocal) return DEPLOYMENT_MODES.staging;
  const isStaging = location && STAGING_HOST_MARKERS.some((marker) => location.hostname.includes(marker));
  return isStaging ? DEPLOYMENT_MODES.staging : DEPLOYMENT_MODES.production;
};

export const DEPLOYMENT_MODE = getDeploymentMode();

export const IS_PRODUCTION = DEPLOYMENT_MODE === DEPLOYMENT_MODES.production;
