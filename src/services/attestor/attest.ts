import type { AttestorReveal, Proof } from '@gtp/shared';
import { ATTEST_BASE64_BODY_HOSTS, ATTESTOR_ERRORS, MILLISECONDS_PER_SECOND } from '@/constants';
import { AttestorError } from '@/errors';
import { signClaim } from './claim';
import { verifyHandshake } from './handshake';
import { readRequest, readResponse } from './http';
import type { TlsRecord } from './tls';
import { readClientTraffic, readServerTraffic } from './traffic';

const OK = 200;

interface Transcript {
  host: string;
  user: string;
  client: TlsRecord[];
  server: TlsRecord[];
}

// Reads the recorded connection with the keys the browser revealed and signs what it says. Only a 200 is signed; any
// other status is reported so the browser can retry or give up.
export const attest = ({ host, user, client, server }: Transcript, reveal: AttestorReveal): Proof => {
  const { suite, clientNext, serverNext } = verifyHandshake(client, server, reveal, host);
  const request = readRequest(readClientTraffic(client, clientNext, suite, reveal.client), host);
  const response = readResponse(readServerTraffic(server, serverNext, suite, reveal.server));
  if (response.status !== OK) throw new AttestorError(ATTESTOR_ERRORS.status, response.status);

  return signClaim({
    v: 1,
    host,
    method: request.method,
    path: request.path,
    requestBody: request.body,
    hiddenBytes: request.hiddenBytes,
    status: response.status,
    responseBody: response.body.toString(ATTEST_BASE64_BODY_HOSTS.includes(host) ? 'base64' : 'utf8'),
    user,
    timestampS: Math.floor(Date.now() / MILLISECONDS_PER_SECOND),
  });
};
