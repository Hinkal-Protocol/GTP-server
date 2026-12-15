import { createHash } from 'crypto';
import { GITHUB_GRAPHQL_URL, GRANOLA_MCP_URL, type Proof } from '@gtp/shared';
import { MILLISECONDS_PER_SECOND, PROOF_CLOCK_SKEW_S, PROOF_ERRORS, PROOF_MAX_AGE_MS } from '@/constants';
import { verifyClaim } from './claim';

export interface VerifiedFetch {
  url: URL;
  method: string;
  requestBody: string;
  status: number;
  body: string;
  user: string;
  timestampS: number;
  identifier: string;
}

// Only a plain GET is accepted. Granola's MCP address and GitHub's GraphQL address only answer POST, so a POST with a
// body is accepted for those two addresses; the body is signed and checked on ingest.
const assertAllowedRequest = (method: string, url: string, body: string): URL => {
  const plainGet = method === 'GET' && body === '';
  const postCall = method === 'POST' && (url === GRANOLA_MCP_URL || url === GITHUB_GRAPHQL_URL) && body !== '';
  if (!plainGet && !postCall) throw new Error(PROOF_ERRORS.unexpectedRequest);

  try {
    return new URL(url);
  } catch {
    throw new Error(PROOF_ERRORS.malformed);
  }
};

// GTP's attestor signed the claim, and it already refused anything but a 200 over TLS 1.3 to an allowed source. The
// claim names the signed-in user it was made for, so a proof cannot be borrowed by someone else or reused much later.
const readProof = (proof: Proof, googleSub: string): VerifiedFetch => {
  const claim = verifyClaim(proof);
  if (claim.user !== googleSub) throw new Error(PROOF_ERRORS.notYours);
  const nowS = Math.floor(Date.now() / MILLISECONDS_PER_SECOND);
  if (
    nowS - claim.timestampS > PROOF_MAX_AGE_MS / MILLISECONDS_PER_SECOND ||
    claim.timestampS > nowS + PROOF_CLOCK_SKEW_S
  ) {
    throw new Error(PROOF_ERRORS.stale);
  }

  const url = assertAllowedRequest(claim.method, `https://${claim.host}${claim.path}`, claim.requestBody);
  if (claim.status !== 200) throw new Error(PROOF_ERRORS.notOk);

  return {
    url,
    method: claim.method,
    requestBody: claim.requestBody,
    status: claim.status,
    body: claim.responseBody,
    user: claim.user,
    timestampS: claim.timestampS,
    identifier: createHash('sha256').update(proof.claim).digest('hex'),
  };
};

export const verifyProofs = (proofs: Proof[], googleSub: string): VerifiedFetch[] =>
  proofs.map((proof) => readProof(proof, googleSub));
