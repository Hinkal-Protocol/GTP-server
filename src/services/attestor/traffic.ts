import type { AttestorReveal, RevealedKey } from '@gtp/shared';
import { ATTESTOR_ERRORS } from '@/constants';
import { AttestorError } from '@/errors';
import { type CipherSuite, HANDSHAKE_TYPE, HandshakeReader, RECORD_TYPE, RecordKey, type TlsRecord } from './tls';

const CLOSE_NOTIFY = 0;
// Content type byte plus authentication tag; the hidden size is what is left of each record.
const RECORD_OVERHEAD = 17;

interface Generation {
  data: Buffer;
  // Whether the generation ended with a KeyUpdate rather than with the stream.
  updated: boolean;
  // Whether the sender ended the stream with an authenticated close_notify.
  closed: boolean;
}

// Opens records with one key until that key is retired by a KeyUpdate, a close_notify arrives, or the records end.
const readGeneration = (
  records: TlsRecord[],
  start: number,
  key: RecordKey,
  allowTickets: boolean,
): Generation & { next: number } => {
  const chunks: Buffer[] = [];
  const reader = new HandshakeReader();
  for (let index = start; index < records.length; index += 1) {
    const { type, content } = key.open(records[index]);
    if (type === RECORD_TYPE.applicationData) {
      chunks.push(content);
    } else {
      if (type === RECORD_TYPE.alert) {
        if (content.length !== 2 || content[1] !== CLOSE_NOTIFY) throw new AttestorError(ATTESTOR_ERRORS.badRecord);
        return { data: Buffer.concat(chunks), updated: false, closed: true, next: index + 1 };
      }
      if (type !== RECORD_TYPE.handshake) throw new AttestorError(ATTESTOR_ERRORS.badRecord);

      for (const message of reader.push(content)) {
        if (message.type === HANDSHAKE_TYPE.keyUpdate && reader.empty) {
          return { data: Buffer.concat(chunks), updated: true, closed: false, next: index + 1 };
        }
        if (message.type !== HANDSHAKE_TYPE.newSessionTicket || !allowTickets) {
          throw new AttestorError(ATTESTOR_ERRORS.badRecord);
        }
      }
    }
  }
  return { data: Buffer.concat(chunks), updated: false, closed: false, next: records.length };
};

export interface ClientTraffic {
  before: Buffer;
  hiddenBytes: number;
  after: Buffer;
}

// The client writes its request in three key generations: revealed, hidden (the token), revealed.
export const readClientTraffic = (
  records: TlsRecord[],
  start: number,
  suite: CipherSuite,
  generations: AttestorReveal['client'],
): ClientTraffic => {
  const [first, hidden, last] = generations;
  if (generations.length !== 3 || !isKey(first) || isKey(hidden) || !isKey(last)) {
    throw new AttestorError(ATTESTOR_ERRORS.badMessage);
  }

  const before = readGeneration(records, start, new RecordKey(suite, first), false);
  if (!before.updated || !Number.isInteger(hidden.hidden) || hidden.hidden < 1) {
    throw new AttestorError(ATTESTOR_ERRORS.badRequest);
  }

  const hiddenRecords = records.slice(before.next, before.next + hidden.hidden);
  if (hiddenRecords.length !== hidden.hidden || hiddenRecords.some((r) => r.type !== RECORD_TYPE.applicationData)) {
    throw new AttestorError(ATTESTOR_ERRORS.badRequest);
  }
  const hiddenBytes = hiddenRecords.reduce((sum, record) => sum + record.body.length - RECORD_OVERHEAD, 0);

  const after = readGeneration(records, before.next + hidden.hidden, new RecordKey(suite, last), false);
  if (after.updated || after.next !== records.length) throw new AttestorError(ATTESTOR_ERRORS.badRequest);

  return { before: before.data, hiddenBytes, after: after.data };
};

export interface ServerTraffic {
  data: Buffer;
  closed: boolean;
}

// The server's whole reply, across however many key generations it used.
export const readServerTraffic = (
  records: TlsRecord[],
  start: number,
  suite: CipherSuite,
  generations: RevealedKey[],
): ServerTraffic => {
  const chunks: Buffer[] = [];
  let index = start;
  for (let g = 0; g < generations.length; g += 1) {
    const generation = readGeneration(records, index, new RecordKey(suite, generations[g]), true);
    chunks.push(generation.data);
    index = generation.next;
    if (!generation.updated) {
      if (g !== generations.length - 1 || index !== records.length) {
        throw new AttestorError(ATTESTOR_ERRORS.badMessage);
      }
      return { data: Buffer.concat(chunks), closed: generation.closed };
    }
  }
  throw new AttestorError(ATTESTOR_ERRORS.badMessage);
};

const isKey = (generation: RevealedKey | { hidden: number } | undefined): generation is RevealedKey =>
  typeof (generation as RevealedKey | undefined)?.key === 'string' &&
  typeof (generation as RevealedKey | undefined)?.iv === 'string';
