import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const MAX_MESSAGE = 4096, MAX_WAITING = 128 * 1024;

/**
 * The server's end of a WebSocket (RFC 6455), as far as this game needs it: short text messages, ping and close.
 * Node has no server for this of its own, and this way the game's server runs without any installed package.
 */
export class Socket {
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};
  /** Time at which the other side was last heard, in milliseconds. */
  heard = Date.now();
  private readonly stream: Duplex;
  private waiting: Buffer = Buffer.alloc(0);
  private parts: Buffer[] = [];
  private closed = false;

  /** Answers the browser's request, or refuses it and returns null. */
  static accept(request: IncomingMessage, stream: Duplex, head: Buffer): Socket | null {
    const key = request.headers['sec-websocket-key'];
    if (request.method !== 'GET' || request.headers.upgrade?.toLowerCase() !== 'websocket' || request.headers['sec-websocket-version'] !== '13' || typeof key !== 'string' || Buffer.from(key, 'base64').length !== 16) {
      stream.on('error', () => {}); stream.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return null;
    }
    const answer = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    stream.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${answer}\r\n\r\n`);
    return new Socket(stream, head);
  }

  private constructor(stream: Duplex, head: Buffer) {
    this.stream = stream;
    if ('setNoDelay' in stream) (stream as Duplex & { setNoDelay(on: boolean): void; setTimeout(ms: number): void }).setNoDelay(true);
    if ('setTimeout' in stream) (stream as Duplex & { setTimeout(ms: number): void }).setTimeout(0);
    stream.on('data', (data: Buffer) => this.read(data));
    stream.on('error', () => this.end());
    stream.on('end', () => this.end());
    stream.on('close', () => this.end());
    // The owner sets its handlers first.
    if (head.length) queueMicrotask(() => this.read(head));
  }

  /** `optional` messages are skipped for someone whose connection cannot keep up. */
  send(text: string, optional = false) {
    if (optional && this.stream.writableLength > MAX_WAITING) return;
    this.frame(1, Buffer.from(text));
  }
  ping() { this.frame(9, Buffer.alloc(0)); }
  close(code = 1000) {
    if (this.closed) return;
    const reason = Buffer.alloc(2); reason.writeUInt16BE(code);
    this.frame(8, reason);
    this.end();
  }

  private end() {
    if (this.closed) return;
    this.closed = true;
    this.stream.end();
    setTimeout(() => this.stream.destroy(), 1000).unref();
    this.onClose();
  }

  private frame(kind: number, data: Buffer) {
    if (this.closed || this.stream.destroyed) return;
    const long = data.length > 65535 ? 8 : data.length > 125 ? 2 : 0, head = Buffer.alloc(2 + long);
    head[0] = 0x80 | kind; head[1] = long === 8 ? 127 : long === 2 ? 126 : data.length;
    if (long === 8) head.writeBigUInt64BE(BigInt(data.length), 2); else if (long === 2) head.writeUInt16BE(data.length, 2);
    this.stream.write(Buffer.concat([head, data]));
  }

  private read(data: Buffer) {
    if (this.closed) return;
    this.heard = Date.now();
    let rest = this.waiting.length ? Buffer.concat([this.waiting, data]) : data;
    while (rest.length >= 2 && !this.closed) {
      const kind = rest[0]! & 15, last = (rest[0]! & 0x80) !== 0, short = rest[1]! & 127, start = short === 126 ? 4 : 2;
      // Browsers always mask, use no reserved bits here, and never have more than this to say.
      if (!(rest[1]! & 0x80) || rest[0]! & 0x70) return this.close(1002);
      if (short === 127) return this.close(1009);
      if (rest.length < start) break;
      const length = short === 126 ? rest.readUInt16BE(2) : short, end = start + 4 + length;
      if (length > MAX_MESSAGE) return this.close(1009);
      if (rest.length < end) break;
      const mask = rest.subarray(start, start + 4), body = Buffer.from(rest.subarray(start + 4, end));
      for (let n = 0; n < length; n++) body[n]! ^= mask[n & 3]!;
      rest = rest.subarray(end);
      if (kind === 8) return this.close(1000);
      if (kind === 9) this.frame(10, body);
      else if (kind === 0 || kind === 1) {
        if ((kind === 0) !== this.parts.length > 0) return this.close(1002);
        this.parts.push(body);
        if (this.parts.length > 16 || this.parts.reduce((n, p) => n + p.length, 0) > MAX_MESSAGE) return this.close(1009);
        if (last) { const text = Buffer.concat(this.parts).toString('utf8'); this.parts = []; this.onMessage(text); }
      } else if (kind !== 10) return this.close(1003);
    }
    this.waiting = Buffer.from(rest);
  }
}
