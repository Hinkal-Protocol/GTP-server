import { type IncomingMessage, request } from 'node:http';
import { HttpStatus } from '@gtp/shared';
import { TEE_ATTESTATION_TIMEOUT_MS, TEE_HOSTNAME, TEE_SOCKET } from '@/constants';

const readToken = async (response: IncomingMessage): Promise<string> => {
  let token = '';
  for await (const chunk of response.setEncoding('utf8')) token += chunk;
  if (response.statusCode !== HttpStatus.Ok) throw new Error(`attestation failed with status ${response.statusCode}`);
  return token.trim();
};

export const requestAttestation = (nonce: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const body = JSON.stringify({ audience: `https://${TEE_HOSTNAME}`, token_type: 'OIDC', nonces: [nonce] });
    const req = request(
      {
        socketPath: TEE_SOCKET,
        path: '/v1/token',
        method: 'POST',
        signal: AbortSignal.timeout(TEE_ATTESTATION_TIMEOUT_MS),
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      },
      (response) => resolve(readToken(response)),
    );
    req.on('error', reject);
    req.end(body);
  });
