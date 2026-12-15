import { constants, createHash, verify, X509Certificate } from 'crypto';
import { rootCertificates } from 'tls';
import type { AttestorReveal } from '@gtp/shared';
import { ATTESTOR_ERRORS } from '@/constants';
import { AttestorError } from '@/errors';
import {
  CIPHER_SUITES,
  type CipherSuite,
  Cursor,
  HANDSHAKE_TYPE,
  type HandshakeMessage,
  HandshakeReader,
  RECORD_TYPE,
  RecordKey,
  type TlsRecord,
} from './tls';

const TLS13 = 0x0304;
const SUPPORTED_VERSIONS_EXTENSION = 0x002b;
// A ServerHello with this random is a HelloRetryRequest, which the client does not need with GTP's sources.
const RETRY_RANDOM = Buffer.from('cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c', 'hex');
const VERIFY_CONTEXT = Buffer.concat([
  Buffer.alloc(64, 0x20),
  Buffer.from('TLS 1.3, server CertificateVerify'),
  Buffer.from([0]),
]);

interface SignatureScheme {
  hash: 'sha256' | 'sha384' | 'sha512' | null;
  pss: boolean;
}

const SIGNATURE_SCHEMES: Record<number, SignatureScheme> = {
  0x0403: { hash: 'sha256', pss: false },
  0x0503: { hash: 'sha384', pss: false },
  0x0603: { hash: 'sha512', pss: false },
  0x0804: { hash: 'sha256', pss: true },
  0x0805: { hash: 'sha384', pss: true },
  0x0806: { hash: 'sha512', pss: true },
  0x0809: { hash: 'sha256', pss: true },
  0x080a: { hash: 'sha384', pss: true },
  0x080b: { hash: 'sha512', pss: true },
  0x0807: { hash: null, pss: false },
};

const HASH_BYTES = { sha256: 32, sha384: 48, sha512: 64 } as const;

let roots: X509Certificate[] | null = null;
const trustedRoots = (): X509Certificate[] => {
  roots ??= rootCertificates.map((pem) => new X509Certificate(pem));
  return roots;
};

const readServerHello = (body: Buffer): CipherSuite => {
  const cursor = new Cursor(body);
  cursor.take(2);
  if (cursor.take(32).equals(RETRY_RANDOM)) throw new AttestorError(ATTESTOR_ERRORS.notTls13);
  cursor.vector(1);
  const suite = CIPHER_SUITES[cursor.number(2)];
  cursor.take(1);

  let version = 0;
  const extensions = new Cursor(cursor.vector(2));
  while (!extensions.done) {
    const type = extensions.number(2);
    const data = extensions.vector(2);
    if (type === SUPPORTED_VERSIONS_EXTENSION && data.length === 2) version = data.readUInt16BE(0);
  }
  if (version !== TLS13 || !suite) throw new AttestorError(ATTESTOR_ERRORS.notTls13);
  return suite;
};

const readCertificates = (body: Buffer): X509Certificate[] => {
  const cursor = new Cursor(body);
  cursor.vector(1);
  const list = new Cursor(cursor.vector(3));
  const certificates: X509Certificate[] = [];
  while (!list.done) {
    certificates.push(new X509Certificate(list.vector(3)));
    list.vector(2);
  }
  if (!certificates.length) throw new AttestorError(ATTESTOR_ERRORS.badCertificate);
  return certificates;
};

const isCurrent = (certificate: X509Certificate, nowMs: number): boolean =>
  Date.parse(certificate.validFrom) <= nowMs && nowMs <= Date.parse(certificate.validTo);

const issuedBy = (certificate: X509Certificate, issuer: X509Certificate): boolean =>
  certificate.checkIssued(issuer) && certificate.verify(issuer.publicKey);

// Walks the chain the server sent from the leaf until a certificate is a trusted root or is signed by one.
const assertChain = (certificates: X509Certificate[], host: string): void => {
  const nowMs = Date.now();
  if (!certificates[0].checkHost(host)) throw new AttestorError(ATTESTOR_ERRORS.badCertificate);

  for (let i = 0; i < certificates.length; i += 1) {
    const certificate = certificates[i];
    if (!isCurrent(certificate, nowMs) || (i > 0 && !certificate.ca)) {
      throw new AttestorError(ATTESTOR_ERRORS.badCertificate);
    }
    const anchored = trustedRoots().some(
      (root) => root.fingerprint256 === certificate.fingerprint256 || issuedBy(certificate, root),
    );
    if (anchored) return;
    const next = certificates[i + 1];
    if (!next || !issuedBy(certificate, next)) throw new AttestorError(ATTESTOR_ERRORS.badCertificate);
  }
  throw new AttestorError(ATTESTOR_ERRORS.badCertificate);
};

const assertCertificateVerify = (body: Buffer, leaf: X509Certificate, transcriptHash: Buffer): void => {
  const cursor = new Cursor(body);
  const scheme = SIGNATURE_SCHEMES[cursor.number(2)];
  const signature = cursor.vector(2);
  if (!scheme) throw new AttestorError(ATTESTOR_ERRORS.badCertificate);

  const signed = Buffer.concat([VERIFY_CONTEXT, transcriptHash]);
  const key = scheme.pss
    ? { key: leaf.publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: HASH_BYTES[scheme.hash!] }
    : { key: leaf.publicKey, dsaEncoding: 'der' as const };
  if (!verify(scheme.hash, signed, key, signature)) throw new AttestorError(ATTESTOR_ERRORS.badCertificate);
};

// Plaintext handshake messages at the start of one direction, and the index of its first encrypted record.
const plaintextHandshake = (records: TlsRecord[]): { messages: HandshakeMessage[]; next: number } => {
  const reader = new HandshakeReader();
  const messages: HandshakeMessage[] = [];
  let index = 0;
  for (; index < records.length; index += 1) {
    const { type, body } = records[index];
    if (type === RECORD_TYPE.applicationData) break;
    if (type === RECORD_TYPE.handshake) messages.push(...reader.push(body));
    else if (type !== RECORD_TYPE.changeCipherSpec) throw new AttestorError(ATTESTOR_ERRORS.badHandshake);
  }
  return { messages, next: index };
};

// Opens encrypted handshake records until Finished, returning the messages and the index of the first record after.
const encryptedHandshake = (
  records: TlsRecord[],
  start: number,
  key: RecordKey,
): { messages: HandshakeMessage[]; next: number } => {
  const reader = new HandshakeReader();
  const messages: HandshakeMessage[] = [];
  for (let index = start; index < records.length; index += 1) {
    if (records[index].type !== RECORD_TYPE.changeCipherSpec) {
      const { type, content } = key.open(records[index]);
      if (type !== RECORD_TYPE.handshake) throw new AttestorError(ATTESTOR_ERRORS.badHandshake);
      messages.push(...reader.push(content));
      if (messages.at(-1)?.type === HANDSHAKE_TYPE.finished) {
        if (!reader.empty) throw new AttestorError(ATTESTOR_ERRORS.badHandshake);
        return { messages, next: index + 1 };
      }
    }
  }
  throw new AttestorError(ATTESTOR_ERRORS.incomplete);
};

interface VerifiedHandshake {
  suite: CipherSuite;
  clientNext: number;
  serverNext: number;
}

// Checks the connection was TLS 1.3 to `host` itself: its certificate chains to a trusted root and the server signed
// this very handshake with it. Returns where application data starts in each direction.
export const verifyHandshake = (
  client: TlsRecord[],
  server: TlsRecord[],
  reveal: AttestorReveal,
  host: string,
): VerifiedHandshake => {
  try {
    const clientPlain = plaintextHandshake(client);
    const serverPlain = plaintextHandshake(server);
    const [clientHello] = clientPlain.messages;
    const [serverHello] = serverPlain.messages;
    if (
      clientPlain.messages.length !== 1 ||
      serverPlain.messages.length !== 1 ||
      clientHello.type !== HANDSHAKE_TYPE.clientHello ||
      serverHello.type !== HANDSHAKE_TYPE.serverHello
    ) {
      throw new AttestorError(ATTESTOR_ERRORS.badHandshake);
    }
    const suite = readServerHello(serverHello.body);

    const serverSide = encryptedHandshake(server, serverPlain.next, new RecordKey(suite, reveal.serverHandshake));
    const [extensions, certificate, certificateVerify] = serverSide.messages;
    if (
      serverSide.messages.length !== 4 ||
      extensions.type !== HANDSHAKE_TYPE.encryptedExtensions ||
      certificate.type !== HANDSHAKE_TYPE.certificate ||
      certificateVerify.type !== HANDSHAKE_TYPE.certificateVerify
    ) {
      throw new AttestorError(ATTESTOR_ERRORS.badHandshake);
    }

    const certificates = readCertificates(certificate.body);
    assertChain(certificates, host);
    const transcriptHash = createHash(suite.hash)
      .update(Buffer.concat([clientHello.raw, serverHello.raw, extensions.raw, certificate.raw]))
      .digest();
    assertCertificateVerify(certificateVerify.body, certificates[0], transcriptHash);

    const clientSide = encryptedHandshake(client, clientPlain.next, new RecordKey(suite, reveal.clientHandshake));
    if (clientSide.messages.length !== 1) throw new AttestorError(ATTESTOR_ERRORS.badHandshake);

    return { suite, clientNext: clientSide.next, serverNext: serverSide.next };
  } catch (error) {
    if (error instanceof AttestorError) throw error;
    throw new AttestorError(ATTESTOR_ERRORS.badHandshake);
  }
};
