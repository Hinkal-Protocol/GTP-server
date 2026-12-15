import { ATTESTOR_ERRORS, ATTESTOR_MAX_HIDDEN_BYTES, ATTESTOR_SECRET_PREFIX } from '@/constants';
import { AttestorError } from '@/errors';
import type { ClientTraffic, ServerTraffic } from './traffic';

const CRLF = '\r\n';
const REQUEST_LINE = /^(GET|POST) (\/[!-~]*) HTTP\/1\.1$/;
const HEADER_LINE = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+):[ \t]*(.*?)[ \t]*$/;
const STATUS_LINE = /^HTTP\/1\.1 (\d{3})(?: .*)?$/;
const CHUNK_SIZE = /^([0-9a-fA-F]{1,8})(?:;.*)?$/;

interface AttestedRequest {
  method: 'GET' | 'POST';
  path: string;
  body: string;
  hiddenBytes: number;
}

// Headers that decide how the body is read must appear once; others (Vary, Set-Cookie) may repeat in a response.
const FRAMING_HEADERS = ['content-length', 'transfer-encoding', 'content-encoding'];

const readHeaders = (lines: string[], error: AttestorError, allowRepeats: boolean): Map<string, string> => {
  const headers = new Map<string, string>();
  for (const line of lines) {
    const match = line.match(HEADER_LINE);
    const name = match?.[1].toLowerCase();
    if (!match || !name) throw error;
    if (headers.has(name) && (!allowRepeats || FRAMING_HEADERS.includes(name))) throw error;
    headers.set(name, match[2]);
  }
  return headers;
};

// The revealed part ends right where the token starts, and the part after it holds nothing but the end of the headers
// and the body. The hidden part sits between, so it is the token plus at most a few extra headers within its size cap.
export const readRequest = ({ before, hiddenBytes, after }: ClientTraffic, host: string): AttestedRequest => {
  const error = new AttestorError(ATTESTOR_ERRORS.badRequest);
  const head = before.toString('latin1');
  const tail = after.toString('utf8');
  if (!head.endsWith(ATTESTOR_SECRET_PREFIX) || !tail.startsWith(CRLF + CRLF)) throw error;
  if (hiddenBytes < 1 || hiddenBytes > ATTESTOR_MAX_HIDDEN_BYTES) throw error;

  const [requestLine, ...headerLines] = head.slice(0, -ATTESTOR_SECRET_PREFIX.length).split(CRLF);
  const request = requestLine.match(REQUEST_LINE);
  if (!request) throw error;
  const headers = readHeaders(headerLines, error, false);
  const method = request[1] as AttestedRequest['method'];
  const body = tail.slice(4);

  if (headers.get('host') !== host || headers.get('accept-encoding') !== 'identity') throw error;
  if (headers.has('transfer-encoding') || headers.has('authorization') || headers.has('expect')) throw error;
  const length = headers.get('content-length');
  if (method === 'GET' ? length !== undefined || body !== '' : length !== String(Buffer.byteLength(body))) {
    throw error;
  }

  return { method, path: request[2], body, hiddenBytes };
};

const decodeChunked = (bytes: Buffer): Buffer => {
  const chunks: Buffer[] = [];
  let offset = 0;
  for (;;) {
    const lineEnd = bytes.indexOf(CRLF, offset);
    if (lineEnd < 0) throw new AttestorError(ATTESTOR_ERRORS.incomplete);
    const size = bytes.toString('latin1', offset, lineEnd).match(CHUNK_SIZE);
    if (!size) throw new AttestorError(ATTESTOR_ERRORS.badResponse);
    const length = parseInt(size[1], 16);
    offset = lineEnd + 2;

    if (length === 0) {
      // Trailer fields, if any, end with an empty line; nothing may follow it.
      const end = bytes.indexOf(CRLF + CRLF, offset - 2);
      if (end < 0) throw new AttestorError(ATTESTOR_ERRORS.incomplete);
      if (end + 4 !== bytes.length) throw new AttestorError(ATTESTOR_ERRORS.badResponse);
      return Buffer.concat(chunks);
    }

    if (offset + length + 2 > bytes.length) throw new AttestorError(ATTESTOR_ERRORS.incomplete);
    chunks.push(bytes.subarray(offset, offset + length));
    if (bytes.toString('latin1', offset + length, offset + length + 2) !== CRLF) {
      throw new AttestorError(ATTESTOR_ERRORS.badResponse);
    }
    offset += length + 2;
  }
};

interface AttestedResponse {
  status: number;
  body: string;
}

// Exactly one complete, uncompressed response, and nothing after it.
export const readResponse = ({ data: bytes, closed }: ServerTraffic): AttestedResponse => {
  const error = new AttestorError(ATTESTOR_ERRORS.badResponse);
  const headEnd = bytes.indexOf(CRLF + CRLF);
  if (headEnd < 0) throw new AttestorError(ATTESTOR_ERRORS.incomplete);

  const [statusLine, ...headerLines] = bytes.toString('latin1', 0, headEnd).split(CRLF);
  const status = statusLine.match(STATUS_LINE);
  if (!status) throw error;
  const headers = readHeaders(headerLines, error, true);
  const encoding = headers.get('content-encoding');
  if (encoding !== undefined && encoding.toLowerCase() !== 'identity') throw error;

  const rest = bytes.subarray(headEnd + 4);
  const transfer = headers.get('transfer-encoding')?.toLowerCase();
  const length = headers.get('content-length');
  let body: Buffer;
  if (transfer !== undefined) {
    if (transfer !== 'chunked' || length !== undefined) throw error;
    body = decodeChunked(rest);
  } else if (length === undefined) {
    // No length given: the body runs until the server closes. Only an authenticated close_notify proves that end;
    // a bare TCP close could cut the body short.
    if (!closed) throw new AttestorError(ATTESTOR_ERRORS.incomplete);
    body = rest;
  } else {
    if (!/^\d{1,10}$/.test(length)) throw error;
    if (rest.length < Number(length)) throw new AttestorError(ATTESTOR_ERRORS.incomplete);
    if (rest.length > Number(length)) throw error;
    body = rest;
  }

  return { status: Number(status[1]), body: body.toString('utf8') };
};
