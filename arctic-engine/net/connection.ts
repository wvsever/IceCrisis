import { PROTOCOL, REFUSED, TAKEN_OVER, type FromClient, type FromServer } from './protocol.ts';

export type Status = 'open' | 'lost' | 'elsewhere' | 'refused';
/** What a connection has to know of the messages, and how patient it is. */
export interface Talk<C, S> {
  join(code: string | null, name: string, token: string | null): C;
  /** The room and the secret in a message that gives them, or null. */ seat(m: S): { code: string; token: string } | null;
  /** Milliseconds before the next try, after so many that failed. */ pause(tries: number): number;
}
export const ROOMS: Talk<FromClient, FromServer> = {
  join: (code, name, token) => ({ t: 'join', v: PROTOCOL, code, name, token }), seat: (m) => (m.t === 'you' ? m : null), pause: (tries) => Math.min(3000, 250 * 1.5 ** tries),
};
/** The browser's connection to the server. Comes back by itself, to the same player. */
export class Connection<C = FromClient, S = FromServer> {
  code: string | null;
  private socket: WebSocket | null = null; private tries = 0; private closed = false;
  private readonly game: string; private readonly name: string; private readonly hear: (m: S) => void; private readonly status: (s: Status) => void; private readonly talk: Talk<C, S>;
  constructor(talk: Talk<C, S>, game: string, code: string | null, name: string, hear: (m: S) => void, status: (s: Status) => void) { this.talk = talk; this.game = game; this.code = code; this.name = name; this.hear = hear; this.status = status; this.open(); }
  send(m: C) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m)); }
  /** Leaves for good. */
  close() { this.closed = true; this.socket?.close(); }
  private open() {
    if (this.closed) return;
    const url = new URL('./ws', location.href.split(/[?#]/)[0]); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = this.socket = new WebSocket(url);
    socket.onopen = () => { this.tries = 0; this.status('open'); this.send(this.talk.join(this.code, this.name, this.code && ticket(this.game, this.code))); };
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as S, seat = this.talk.seat(m);
      if (seat) { this.code = seat.code; try { sessionStorage.setItem(`${this.game}:${seat.code}`, seat.token); } catch { /* Without it a reload makes a new player. */ } }
      this.hear(m);
    };
    socket.onclose = (e) => {
      if (this.closed) return;
      if (e.code === TAKEN_OVER) return this.status('elsewhere');
      if (e.code === REFUSED) return this.status('refused');
      this.status('lost'); setTimeout(() => this.open(), this.talk.pause(this.tries++));
    };
  }
}
/** The secret with which this tab gets its own player back. It is never in the address. */
export function ticket(game: string, code: string): string | null { try { return sessionStorage.getItem(`${game}:${code}`); } catch { return null; } }
