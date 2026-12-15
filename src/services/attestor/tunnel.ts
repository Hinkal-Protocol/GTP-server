import { connect, type Socket } from 'net';
import { ATTESTOR_CONNECT_TIMEOUT_MS, ATTESTOR_ERRORS, ATTESTOR_MAX_BYTES, TLS_PORT } from '@/constants';
import { AttestorError } from '@/errors';
import { RecordSplitter } from './tls';

interface TunnelEvents {
  onServerBytes: (bytes: Buffer) => void;
  onEnd: (error?: AttestorError) => void;
}

// A TCP connection to the source that the browser's TLS runs over. When recording, both directions are kept as TLS
// records, exactly as they crossed this server.
export class Tunnel {
  readonly client = new RecordSplitter();

  readonly server = new RecordSplitter();

  private bytes = 0;

  private ended = false;

  private constructor(
    private readonly socket: Socket,
    private readonly recording: boolean,
    private readonly events: TunnelEvents,
  ) {
    socket.on('data', (chunk: Buffer) => {
      if (!this.count(chunk, this.server)) return;
      events.onServerBytes(chunk);
    });
    socket.on('error', () => this.end(new AttestorError(ATTESTOR_ERRORS.unreachable)));
    socket.on('close', () => this.end());
  }

  static open(host: string, recording: boolean, events: TunnelEvents): Promise<Tunnel> {
    return new Promise((resolve, reject) => {
      const socket = connect({ host, port: TLS_PORT, timeout: ATTESTOR_CONNECT_TIMEOUT_MS });
      const fail = () => {
        socket.destroy();
        reject(new AttestorError(ATTESTOR_ERRORS.unreachable));
      };
      socket.once('timeout', fail);
      socket.once('error', fail);
      socket.once('connect', () => {
        socket.off('timeout', fail);
        socket.off('error', fail);
        socket.setTimeout(0);
        resolve(new Tunnel(socket, recording, events));
      });
    });
  }

  write(chunk: Buffer): void {
    if (this.count(chunk, this.client)) this.socket.write(chunk);
  }

  close(): void {
    this.ended = true;
    this.socket.destroy();
  }

  private count(chunk: Buffer, splitter: RecordSplitter): boolean {
    if (this.ended) return false;
    this.bytes += chunk.length;
    if (this.bytes > ATTESTOR_MAX_BYTES) {
      this.end(new AttestorError(ATTESTOR_ERRORS.tooLarge));
      return false;
    }
    if (!this.recording) return true;
    try {
      splitter.push(chunk);
      return true;
    } catch (error) {
      this.end(error instanceof AttestorError ? error : new AttestorError(ATTESTOR_ERRORS.badRecord));
      return false;
    }
  }

  private end(error?: AttestorError): void {
    if (this.ended) return;
    this.ended = true;
    this.socket.destroy();
    this.events.onEnd(error);
  }
}
