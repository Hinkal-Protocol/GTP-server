import type { AttestorErrorCode } from '@/types';

// A connection could not be attested. `status` is set when the source answered with an error status.
export class AttestorError extends Error {
  constructor(
    readonly code: AttestorErrorCode,
    readonly status?: number,
  ) {
    super(code);
    this.name = 'AttestorError';
  }
}
