import { ATTESTOR_ERRORS } from '@/constants';
import { AttestorError } from '@/errors';

// Reads TLS's length-prefixed fields; running past the end means a malformed handshake.
export class Cursor {
  private offset = 0;

  constructor(private readonly bytes: Buffer) {}

  take(length: number): Buffer {
    if (this.offset + length > this.bytes.length) throw new AttestorError(ATTESTOR_ERRORS.badHandshake);
    const slice = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return slice;
  }

  number(bytes: number): number {
    return this.take(bytes).readUIntBE(0, bytes);
  }

  vector(lengthBytes: number): Buffer {
    return this.take(this.number(lengthBytes));
  }

  get done(): boolean {
    return this.offset === this.bytes.length;
  }
}
