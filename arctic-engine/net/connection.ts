import { PROTOCOL, REFUSED, TAKEN_OVER, type FromClient, type FromServer } from './protocol.ts';

export type Status = 'open' | 'lost' | 'elsewhere' | 'refused';
/** The browser's connection to the server. Comes back by itself, to the same bear. */
export class Connection {
  code: string | null;
  private socket: WebSocket | null = null; private tries = 0; private closed = false;
  private readonly game: string; private readonly name: string; private readonly hear: (m: FromServer) => void; private readonly status: (s: Status) => void;
  constructor(game: string, code: string | null, name: string, hear: (m: FromServer) => void, status: (s: Status) => void) { this.game = game; this.code = code; this.name = name; this.hear = hear; this.status = status; this.open(); }
  send(m: FromClient) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m)); }
  close() { this.closed = true; this.socket?.close(); }
  private open() {
    if (this.closed) return;
    const url = new URL('./ws', location.href.split(/[?#]/)[0]); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = this.socket = new WebSocket(url);
    socket.onopen = () => { this.tries = 0; this.status('open'); this.send({ t: 'join', v: PROTOCOL, code: this.code, name: this.name, token: this.code && ticket(this.game, this.code) }); };
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as FromServer;
      if (m.t === 'you') { this.code = m.code; try { sessionStorage.setItem(`${this.game}:${m.code}`, m.token); } catch { /* Without it a reload makes a new player. */ } }
      this.hear(m);
    };
    socket.onclose = (e) => {
      if (this.closed) return;
      if (e.code === TAKEN_OVER) return this.status('elsewhere');
      if (e.code === REFUSED) return this.status('refused');
      this.status('lost'); setTimeout(() => this.open(), Math.min(3000, 250 * 1.5 ** this.tries++));
    };
  }
}
/** The secret with which this tab gets its own bear back. It is never in the address. */
export function ticket(game: string, code: string): string | null { try { return sessionStorage.getItem(`${game}:${code}`); } catch { return null; } }
