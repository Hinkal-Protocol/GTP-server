import type { AccountId } from './connector.types';
import type { EvidenceSourceId } from './evidence.types';
import type { CheckDepth, CheckPayer } from './request.types';

// What GTP's attestor saw over one TLS 1.3 connection, for the signed-in user who asked. `hiddenBytes` is the size of
// the part kept from it (the token).
export interface ProofClaim {
  v: 1;
  host: string;
  method: 'GET' | 'POST';
  path: string;
  requestBody: string;
  hiddenBytes: number;
  status: number;
  responseBody: string;
  user: string;
  timestampS: number;
}

// `claim` is the JSON of a ProofClaim, signed exactly as sent.
export interface Proof {
  claim: string;
  signature: string;
}

// Keys the browser hands to the attestor after the exchange, base64. A `hidden` generation is never revealed; only
// its record count is given.
export interface RevealedKey {
  key: string;
  iv: string;
}

export interface AttestorReveal {
  clientHandshake: RevealedKey;
  serverHandshake: RevealedKey;
  client: Array<RevealedKey | { hidden: number }>;
  server: RevealedKey[];
}

export type AttestorRequest =
  { t: 'open'; mode: 'attest' | 'relay'; host: string } | ({ t: 'reveal' } & AttestorReveal);

export type AttestorResponse = { t: 'claim'; proof: Proof } | { t: 'error'; code: string; status?: number };

// What the server read from verified proofs, signed by it and bound to the user, the question and when it was sealed.
// `data` is the gzipped, base64 evidence; the browser only carries it back to the check.
export interface SealedEvidence {
  sealedAtS: number;
  data: string;
  signature: string;
}

// Marks which tab owns a running check, so only that tab can send its proofs and start it.
export interface CheckRun {
  runId: string;
}

export interface AbortCheckInput extends CheckRun {
  cancelled?: boolean;
}

export interface CheckChoice {
  depth: CheckDepth;
  exclusions: string;
  exclusionsNote: string;
  exclusionsOwnNote: string;
  exclusionsNoteSignature: string;
  paidBy: CheckPayer;
}

export type SavedCheckChoice = Pick<CheckChoice, 'depth' | 'exclusions'>;

export interface ExclusionsNoteInput {
  exclusions: string;
  paidBy: CheckPayer;
  connected: AccountId[];
}

export interface CheckPayerStatus {
  askerCanPay: boolean;
  answererCanPay: boolean;
  teamCanPay: boolean;
}

export interface ExclusionsNoteResponse {
  note: string;
  ownNote: string;
  signature: string;
}

// One chunk of proofs, plus the evidence sealed from the chunks before it.
export interface SealProofsInput extends Partial<CheckRun> {
  proofs: Proof[];
  sealed: SealedEvidence | null;
}

export interface SealProofsResponse {
  sealed: SealedEvidence;
}

export interface AnalyzeInput extends Partial<CheckRun> {
  sealed: SealedEvidence;
  unread?: EvidenceSourceId[];
}
