import { DEPLOYMENT_MODE, type DeploymentMode } from '@gtp/shared';

export const IS_TEE = process.env.TEE === 'true';

const TEE_HOSTNAMES: Record<DeploymentMode, string> = {
  development: 'localhost',
  staging: 'api-tee-staging.askgtp.com',
  production: 'api-tee.askgtp.com',
};

export const TEE_HOSTNAME = TEE_HOSTNAMES[DEPLOYMENT_MODE];
export const TEE_SOCKET = '/run/container_launcher/teeserver.sock';
export const TEE_ATTESTATION_TIMEOUT_MS = 20_000; // 20 s
export const TEE_KEEP_ALIVE_TIMEOUT_MS = 620_000; // 620 s
