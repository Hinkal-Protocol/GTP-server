import { type BaseExternalAccountClient, ExternalAccountClient } from 'google-auth-library';

const CLOUD_PLATFORM_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const ATTESTATION_TOKEN_PATH = '/run/container_launcher/attestation_verifier_claims_token';

export const getTeeCredentials = (wifAudience: string): BaseExternalAccountClient => {
  const client = ExternalAccountClient.fromJSON({
    type: 'external_account',
    audience: wifAudience,
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    token_url: 'https://sts.googleapis.com/v1/token',
    credential_source: { file: ATTESTATION_TOKEN_PATH },
    scopes: [CLOUD_PLATFORM_SCOPE],
  });
  if (!client) throw new Error('Failed to build attested TEE credentials');
  return client;
};
