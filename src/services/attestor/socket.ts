import type { IncomingMessage, Server } from 'http';
import type { Duplex } from 'stream';
import {
  ACCOUNT_HEADER,
  ACCOUNT_QUERY_PARAM,
  ALLOWED_WEB_ORIGINS,
  type AttestorRequest,
  type AttestorResponse,
  INVITATION_REQUIRED,
} from '@gtp/shared';
import cookieParser from 'cookie-parser';
import type { Request, Response } from 'express';
import { type RawData, type WebSocket, WebSocketServer } from 'ws';
import {
  ATTEST_HOSTS,
  ATTESTOR_ERRORS,
  ATTESTOR_IDLE_MS,
  ATTESTOR_LIFETIME_MS,
  ATTESTOR_MAX_MESSAGE_BYTES,
  ATTESTOR_MAX_PENDING_BYTES,
  ATTESTOR_MAX_SOCKETS_PER_USER,
  ATTESTOR_PATH,
  BASE_URL,
  RELAY_HOSTS,
  SESSION_SECRET,
} from '@/constants';
import { AttestorError } from '@/errors';
import { Logger } from '@/functions/utils';
import { sessionFromRequest } from '@/middlewares/requireSession';
import { attest } from './attest';
import { Tunnel } from './tunnel';

const ENDPOINT = `${BASE_URL.replace(/\/$/, '')}${ATTESTOR_PATH}`;
const readCookies = cookieParser(SESSION_SECRET);
const openSockets = new Map<string, number>();

const refuse = (socket: Duplex, status: string): void => {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
};

// The same people who may start a proof session may attest: signed in, and let in when invitations are required.
const googleSubOf = async (req: IncomingMessage): Promise<string | null> => {
  readCookies(req as Request, {} as Response, () => undefined);
  const account = new URL(req.url ?? '/', 'http://localhost').searchParams.get(ACCOUNT_QUERY_PARAM);
  if (account) req.headers[ACCOUNT_HEADER] = account;
  const session = await sessionFromRequest(req as Request);
  if (!session || (INVITATION_REQUIRED && !session.accessGrantedAt)) return null;
  return session.googleSub;
};

const parseMessage = (data: RawData): AttestorRequest | null => {
  try {
    const message = JSON.parse(data.toString()) as AttestorRequest | null;
    return typeof message?.t === 'string' ? message : null;
  } catch {
    return null;
  }
};

const isOpen = (message: AttestorRequest | null): message is Extract<AttestorRequest, { t: 'open' }> =>
  message?.t === 'open' && typeof message.host === 'string' && (message.mode === 'attest' || message.mode === 'relay');

const isReveal = (message: AttestorRequest | null): message is Extract<AttestorRequest, { t: 'reveal' }> =>
  message?.t === 'reveal' &&
  Array.isArray(message.client) &&
  Array.isArray(message.server) &&
  typeof message.clientHandshake?.key === 'string' &&
  typeof message.serverHandshake?.key === 'string';

interface ProofState {
  open: Extract<AttestorRequest, { t: 'open' }>;
  tunnel: Tunnel | null;
  pending: Buffer[];
  pendingBytes: number;
  timer: NodeJS.Timeout;
}

const errorResponse = (error: unknown): AttestorResponse =>
  error instanceof AttestorError
    ? { t: 'error', code: error.code, ...(error.status !== undefined && { status: error.status }) }
    : { t: 'error', code: ATTESTOR_ERRORS.badMessage };

// One browser connection runs proofs one after another: `open` names the source, raw TLS bytes flow both ways, and in
// attest mode `reveal` turns the recorded connection into a claim signed for the signed-in user. Each proof ends with
// one `claim` or `error`, and the socket then takes the next `open`. A relay ends the socket with its exchange.
const serve = (ws: WebSocket, googleSub: string): void => {
  let proof: ProofState | null = null;
  let idle: NodeJS.Timeout | undefined;
  let closed = false;

  const send = (response: AttestorResponse) => {
    if (!closed) ws.send(JSON.stringify(response));
  };
  const close = () => {
    if (closed) return;
    endProof();
    closed = true;
    ws.close();
  };
  const armIdle = () => {
    clearTimeout(idle);
    idle = setTimeout(close, ATTESTOR_IDLE_MS);
  };
  const endProof = (response?: AttestorResponse) => {
    const ended = proof;
    if (!ended) return;
    proof = null;
    clearTimeout(ended.timer);
    ended.tunnel?.close();
    if (response) send(response);
    if (ended.open.mode === 'relay') close();
    else armIdle();
  };
  // Callbacks of an earlier proof can still fire after it ended; they must not touch the next one.
  const failProof = (state: ProofState, error: unknown) => {
    if (proof === state) endProof(errorResponse(error));
  };

  // A broken frame or an oversized message emits 'error' and then 'close'; without a listener it would crash the server.
  ws.on('error', () => undefined);
  ws.on('close', () => {
    endProof();
    closed = true;
    clearTimeout(idle);
    openSockets.set(googleSub, (openSockets.get(googleSub) ?? 1) - 1);
    if (!openSockets.get(googleSub)) openSockets.delete(googleSub);
  });
  armIdle();

  const connect = async (state: ProofState) => {
    const { mode, host } = state.open;
    if (!(mode === 'attest' ? ATTEST_HOSTS : RELAY_HOSTS).includes(host)) {
      throw new AttestorError(ATTESTOR_ERRORS.hostNotAllowed);
    }

    const tunnel = await Tunnel.open(host, mode === 'attest', {
      onServerBytes: (bytes) => {
        if (proof === state && !closed) ws.send(bytes);
      },
      // In attest mode the source closing is normal: the browser still has to reveal its keys.
      onEnd: (error) => {
        if (error) failProof(state, error);
        else if (mode === 'relay' && proof === state) endProof();
      },
    });
    if (proof !== state) {
      tunnel.close();
      return;
    }
    state.tunnel = tunnel;
    for (const chunk of state.pending.splice(0)) tunnel.write(chunk);
  };

  const start = (open: ProofState['open']) => {
    clearTimeout(idle);
    const state: ProofState = {
      open,
      tunnel: null,
      pending: [],
      pendingBytes: 0,
      timer: setTimeout(() => failProof(state, new AttestorError(ATTESTOR_ERRORS.timedOut)), ATTESTOR_LIFETIME_MS),
    };
    proof = state;
    connect(state).catch((error: unknown) => failProof(state, error));
  };

  const reveal = (state: ProofState, tunnel: Tunnel, message: Extract<AttestorRequest, { t: 'reveal' }>) => {
    tunnel.close();
    try {
      const claim = attest(
        { host: state.open.host, user: googleSub, client: tunnel.client.records, server: tunnel.server.records },
        message,
      );
      endProof({ t: 'claim', proof: claim });
    } catch (error) {
      endProof(errorResponse(error));
    }
  };

  ws.on('message', (data, isBinary) => {
    if (closed) return undefined;
    if (isBinary) {
      const chunk = Buffer.isBuffer(data) ? data : Buffer.concat(data as Buffer[]);
      // Bytes with no proof running were sent for one that already ended here (the browser had not yet seen the
      // `error`), so they are dropped; they reach no source.
      if (!proof) return undefined;
      if (proof.tunnel) return proof.tunnel.write(chunk);
      proof.pendingBytes += chunk.length;
      if (proof.pendingBytes > ATTESTOR_MAX_PENDING_BYTES)
        return failProof(proof, new AttestorError(ATTESTOR_ERRORS.tooLarge));
      proof.pending.push(chunk);
      return undefined;
    }

    // A control message out of order means the browser and this socket disagree on where a proof starts, so it ends.
    const message = parseMessage(data);
    if (!proof && isOpen(message)) return start(message);
    if (proof?.tunnel && proof.open.mode === 'attest' && isReveal(message)) return reveal(proof, proof.tunnel, message);
    return close();
  });
};

// Proven fetches run over a WebSocket on the API's own server, so no separate attestor service is needed.
export const attachAttestor = (server: Server): void => {
  const wss = new WebSocketServer({ noServer: true, maxPayload: ATTESTOR_MAX_MESSAGE_BYTES });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const handle = async () => {
      if (new URL(req.url ?? '/', 'http://localhost').pathname !== ENDPOINT) return refuse(socket, '404 Not Found');
      if (!(ALLOWED_WEB_ORIGINS as readonly string[]).includes(req.headers.origin ?? '')) {
        return refuse(socket, '403 Forbidden');
      }

      const googleSub = await googleSubOf(req);
      if (!googleSub) return refuse(socket, '401 Unauthorized');
      if ((openSockets.get(googleSub) ?? 0) >= ATTESTOR_MAX_SOCKETS_PER_USER) {
        return refuse(socket, '429 Too Many Requests');
      }

      // Counted only once the WebSocket exists, so a failed upgrade never leaves a slot taken.
      return wss.handleUpgrade(req, socket, head, (ws) => {
        openSockets.set(googleSub, (openSockets.get(googleSub) ?? 0) + 1);
        serve(ws, googleSub);
      });
    };

    handle().catch(() => {
      Logger.error('attestor upgrade failed');
      refuse(socket, '500 Internal Server Error');
    });
  });
};
