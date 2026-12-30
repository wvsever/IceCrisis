import { REFUSED, TAKEN_OVER, type FromClient, type FromServer } from './protocol.ts';

/** The browser's connection to the server. Comes back by itself, to the same boat. */
export class Connection {
  race: string | null;
  private socket: WebSocket | null = null;
  private tries = 0; private closed = false;
  private readonly name: string;
  private readonly hear: (m: FromServer) => void;
  private readonly status: (s: 'open' | 'lost' | 'elsewhere' | 'refused') => void;
  constructor(race: string | null, name: string, hear: (m: FromServer) => void, status: (s: 'open' | 'lost' | 'elsewhere' | 'refused') => void) {
    this.race = race; this.name = name; this.hear = hear; this.status = status;
    this.open();
  }
  send(m: FromClient) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m)); }
  /** Leaves the race for good. */
  close() { this.closed = true; this.socket?.close(); }

  private open() {
    if (this.closed) return;
    const url = new URL('ws', location.href.split(/[?#]/)[0]); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = this.socket = new WebSocket(url);
    socket.onopen = () => { this.tries = 0; this.status('open'); this.send({ t: 'join', race: this.race, name: this.name, token: this.race && ticket(this.race) }); };
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as FromServer;
      if (m.t === 'you') { this.race = m.race; try { sessionStorage.setItem(`ice-race:${m.race}`, m.token); } catch { /* Private windows may refuse: then a reload makes a new player. */ } }
      this.hear(m);
    };
    socket.onclose = (e) => {
      if (this.closed) return;
      if (e.code === TAKEN_OVER) return this.status('elsewhere');
      if (e.code === REFUSED) return this.status('refused');
      this.status('lost'); // The boat waits only two seconds, so the first attempts follow quickly.
      setTimeout(() => this.open(), this.tries++ < 8 ? 200 : 1000);
    };
  }
}
/** What proves that this tab was in the race before. */
export const ticket = (race: string) => { try { return sessionStorage.getItem(`ice-race:${race}`); } catch { return null; } };
