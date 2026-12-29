import { randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { TEE_ATTESTATION_TIMEOUT_MS } from '../src/constants/tee.constants';
import { Logger } from '../src/functions/utils/logger';

const GOOGLE_ISSUER = 'https://confidentialcomputing.googleapis.com';
const GOOGLE_KEYS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/metadata/jwk/signer@confidentialspace-sign.iam.gserviceaccount.com',
  ),
);
const GCP_PROJECT_ID = 'global-trust-protocol';
const MIN_CONFIDENTIAL_SPACE_VERSION = 261001;

interface WorkloadClaims {
  eat_nonce: string | string[];
  hwmodel: string;
  swname: string;
  swversion: string[];
  dbgstat: string;
  submods: {
    confidential_space: { support_attributes: string[] };
    gce: { project_id: string; instance_name: string };
    container: { image_digest: string };
  };
}

const fetchAttestation = async (url: URL): Promise<string> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(TEE_ATTESTATION_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`attestation failed with status ${response.status}`);
  return response.text();
};

// The same checks as the workload identity pool, so the attested VM is one that may read GTP's secrets.
const isProductionConfidentialSpace = ({ hwmodel, swname, swversion, dbgstat, submods }: WorkloadClaims): boolean =>
  hwmodel === 'GCP_AMD_SEV' &&
  swname === 'CONFIDENTIAL_SPACE' &&
  Number(swversion[0]) >= MIN_CONFIDENTIAL_SPACE_VERSION &&
  dbgstat === 'disabled-since-boot' &&
  submods.confidential_space.support_attributes.includes('STABLE');

const verifyAttestation = async (
  hostname: string,
  token: string,
  nonce: string,
  digest: string,
): Promise<WorkloadClaims> => {
  const { payload } = await jwtVerify<WorkloadClaims>(token, GOOGLE_KEYS, {
    issuer: GOOGLE_ISSUER,
    audience: `https://${hostname}`,
  });

  if (![payload.eat_nonce].flat().includes(nonce)) throw new Error('The attestation is for another request');
  if (!isProductionConfidentialSpace(payload)) throw new Error('Not a production Confidential Space VM');
  if (payload.submods.gce.project_id !== GCP_PROJECT_ID) throw new Error('The VM is in another project');
  if (payload.submods.container.image_digest !== digest) throw new Error('The VM runs another image');
  return payload;
};

const main = async () => {
  const [, , hostname, digest] = process.argv;
  if (!hostname || !digest) throw new Error('Usage: verify-tee.ts <hostname> sha256:<image digest>');

  const nonce = randomUUID();
  const token = await fetchAttestation(new URL(`https://${hostname}/attestation?nonce=${nonce}`));
  const { submods } = await verifyAttestation(hostname, token, nonce, digest);
  Logger.log('Verified the TEE behind', hostname, submods.gce.instance_name, digest);
};

main().catch((error: Error) => {
  Logger.error('TEE verification failed:', error.message);
  process.exitCode = 1;
});
