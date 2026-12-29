export interface HandshakeMessage {
  type: number;
  body: Buffer;
  raw: Buffer;
}

// Handshake messages can span records, so their bytes are collected and read whole.
export class HandshakeReader {
  private pending = Buffer.alloc(0);

  push(content: Buffer): HandshakeMessage[] {
    this.pending = Buffer.concat([this.pending, content]);
    const messages: HandshakeMessage[] = [];
    while (this.pending.length >= 4) {
      const length = this.pending.readUIntBE(1, 3);
      if (this.pending.length < 4 + length) break;
      messages.push({
        type: this.pending[0],
        body: this.pending.subarray(4, 4 + length),
        raw: this.pending.subarray(0, 4 + length),
      });
      this.pending = this.pending.subarray(4 + length);
    }
    return messages;
  }

  get empty(): boolean {
    return this.pending.length === 0;
  }
}
