import { ATTESTOR_ERRORS } from '@/constants';
import { AttestorError } from '@/errors';
import { RECORD_HEADER_BYTES, RECORD_MAX_BYTES } from './tls.constants';

export interface TlsRecord {
  type: number;
  header: Buffer;
  body: Buffer;
}

// Cuts one direction of the TCP stream into TLS records as the bytes pass through.
export class RecordSplitter {
  readonly records: TlsRecord[] = [];

  private pending = Buffer.alloc(0);

  push(chunk: Buffer): void {
    this.pending = Buffer.concat([this.pending, chunk]);
    while (this.pending.length >= RECORD_HEADER_BYTES) {
      const length = this.pending.readUInt16BE(3);
      if (length > RECORD_MAX_BYTES) throw new AttestorError(ATTESTOR_ERRORS.badRecord);
      if (this.pending.length < RECORD_HEADER_BYTES + length) return;

      this.records.push({
        type: this.pending[0],
        header: this.pending.subarray(0, RECORD_HEADER_BYTES),
        body: this.pending.subarray(RECORD_HEADER_BYTES, RECORD_HEADER_BYTES + length),
      });
      this.pending = this.pending.subarray(RECORD_HEADER_BYTES + length);
    }
  }
}
