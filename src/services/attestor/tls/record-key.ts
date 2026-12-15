import { createDecipheriv } from 'crypto';
import type { RevealedKey } from '@gtp/shared';
import { ATTESTOR_ERRORS } from '@/constants';
import { AttestorError } from '@/errors';
import type { TlsRecord } from './record-splitter';
import { type CipherSuite, RECORD_TAG_BYTES, RECORD_TYPE, TLS13_IV_BYTES } from './tls.constants';

interface OpenedRecord {
  type: number;
  content: Buffer;
}

// One key generation of one direction. TLS 1.3 numbers records from 0 for each key, and mixes the number into the IV.
export class RecordKey {
  private sequence = 0n;

  private readonly key: Buffer;

  private readonly iv: Buffer;

  constructor(
    private readonly suite: CipherSuite,
    revealed: RevealedKey,
  ) {
    this.key = Buffer.from(revealed.key, 'base64');
    this.iv = Buffer.from(revealed.iv, 'base64');
    if (this.key.length !== suite.keyBytes || this.iv.length !== TLS13_IV_BYTES)
      throw new AttestorError(ATTESTOR_ERRORS.badMessage);
  }

  open({ type, header, body }: TlsRecord): OpenedRecord {
    if (type !== RECORD_TYPE.applicationData || body.length <= RECORD_TAG_BYTES) {
      throw new AttestorError(ATTESTOR_ERRORS.badRecord);
    }

    const nonce = Buffer.from(this.iv);
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(this.sequence);
    // eslint-disable-next-line no-bitwise
    for (let i = 0; i < 8; i += 1) nonce[4 + i] ^= counter[i];
    this.sequence += 1n;

    let plaintext: Buffer;
    try {
      const decipher = createDecipheriv(this.suite.cipher as 'aes-128-gcm', this.key, nonce, {
        authTagLength: RECORD_TAG_BYTES,
      });
      decipher.setAAD(header);
      decipher.setAuthTag(body.subarray(body.length - RECORD_TAG_BYTES));
      plaintext = Buffer.concat([decipher.update(body.subarray(0, body.length - RECORD_TAG_BYTES)), decipher.final()]);
    } catch {
      throw new AttestorError(ATTESTOR_ERRORS.badRecord);
    }

    // The real content type is the last non-zero byte; zeros after it are padding.
    let end = plaintext.length - 1;
    while (end >= 0 && plaintext[end] === 0) end -= 1;
    if (end < 0) throw new AttestorError(ATTESTOR_ERRORS.badRecord);
    return { type: plaintext[end], content: plaintext.subarray(0, end) };
  }
}
