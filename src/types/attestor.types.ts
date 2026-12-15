import type { ATTESTOR_ERRORS } from '@/constants';

export type AttestorErrorCode = (typeof ATTESTOR_ERRORS)[keyof typeof ATTESTOR_ERRORS];
