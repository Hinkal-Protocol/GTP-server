import { createPrivateKey, createPublicKey, type KeyObject, sign, verify } from 'crypto';
import type { Proof, ProofClaim } from '@gtp/shared';
import { ATTESTOR_SIGNING_KEY, PROOF_ERRORS } from '@/constants';

let signingKey: KeyObject | null = null;
let verifyingKey: KeyObject | null = null;

const attestorKey = (): KeyObject => {
  signingKey ??= createPrivateKey({ key: Buffer.from(ATTESTOR_SIGNING_KEY, 'base64'), format: 'der', type: 'pkcs8' });
  return signingKey;
};

const verifyKey = (): KeyObject => {
  verifyingKey ??= createPublicKey(attestorKey());
  return verifyingKey;
};

const isString = (value: unknown): value is string => typeof value === 'string';

const isClaim = (claim: Partial<ProofClaim> | null): claim is ProofClaim =>
  claim?.v === 1 &&
  isString(claim.host) &&
  (claim.method === 'GET' || claim.method === 'POST') &&
  isString(claim.path) &&
  isString(claim.requestBody) &&
  typeof claim.hiddenBytes === 'number' &&
  typeof claim.status === 'number' &&
  isString(claim.responseBody) &&
  isString(claim.user) &&
  typeof claim.timestampS === 'number';

export const signClaim = (claim: ProofClaim): Proof => {
  const json = JSON.stringify(claim);
  return { claim: json, signature: sign(null, Buffer.from(json), attestorKey()).toString('base64url') };
};

// The signature is checked over the exact string before it is read, so a changed byte anywhere fails here.
export const verifyClaim = ({ claim, signature }: Proof): ProofClaim => {
  if (!isString(claim) || !isString(signature)) throw new Error(PROOF_ERRORS.malformed);
  if (!verify(null, Buffer.from(claim), verifyKey(), Buffer.from(signature, 'base64url'))) {
    throw new Error(PROOF_ERRORS.notVerified);
  }

  let parsed: Partial<ProofClaim> | null;
  try {
    parsed = JSON.parse(claim) as Partial<ProofClaim> | null;
  } catch {
    throw new Error(PROOF_ERRORS.malformed);
  }
  if (!isClaim(parsed)) throw new Error(PROOF_ERRORS.malformed);
  return parsed;
};
