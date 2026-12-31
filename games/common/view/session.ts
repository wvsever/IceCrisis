/** The player's place in a room: the connection, what the server last said, and the pilot that plays ahead of it. */
import { Connection, ROOMS, type Status } from '../../../arctic-engine/net/connection.ts';
import { Pilot } from '../../../arctic-engine/net/pilot.ts';
import type { FromServer, Ping } from '../../../arctic-engine/net/protocol.ts';
import type { Game, Room, World } from './game.ts';

export interface Told {
  note(text: string): void;
  entered(code: string): void;
  /** Another match, or another seat in it. */ seated(mine: number): void;
  /** Called before `room` when the phase is another one. */ phase(before: string | undefined): void;
  room(): void;
  ping(from: number, what: Ping, x: number, z: number): void;
  /** Something about the connection for who is playing; empty when all is well. */ net(text: string): void;
  /** The server or another tab ended it. */ ended(): void;
}

export class Session<W extends World, T, S, R> {
  room: Room<R> | null = null; me = 0; pilot: Pilot<W, T, S> | null = null; /** Settled when the server first knows this player. */ readonly welcome: Promise<void>;
  private readonly game: Game<W, T, S, R>; private readonly told: Told; private connection: Connection | null = null; private era = 0; private slots = ''; private welcomed = () => {};
  constructor(game: Game<W, T, S, R>, told: Told) { this.game = game; this.told = told; this.welcome = new Promise<void>((done) => { this.welcomed = done; }); }

  get playing() { return this.room?.phase === 'active' && !!this.pilot; }
  player(id: number | null | undefined) { return this.room?.players.find((p) => p.id === id); }
  join(code: string | null, name: string) { this.connection = new Connection(ROOMS, this.game.id, code, name, this.hear, this.status); }
  leave() { this.connection?.close(); this.connection = null; this.room = null; this.pilot = null; this.slots = ''; }
  send(m: Parameters<Connection['send']>[0]) { this.connection?.send(m); }
  /** One step of the rules with these keys. */
  tick(keys: number) { const { pilot } = this; if (!pilot) return; pilot.tick(this.playing ? keys : 0); const post = pilot.post(); if (post && this.playing) this.send({ t: 'keys', era: this.era, ...post }); }

  private readonly hear = (m: FromServer) => {
    const { told } = this;
    if (m.t === 'you') { this.me = m.id; this.welcomed(); history.replaceState(null, '', `${location.pathname}${location.search}#${m.code}`); told.entered(m.code); }
    else if (m.t === 'room') {
      const before = this.room?.phase, room = this.room = m as Room<R>; if (m.era !== this.era) { this.era = m.era; this.pilot?.renew(); }
      const mine = room.slots.indexOf(this.me), key = `${room.slots.join()}|${mine}`;
      if (room.phase === 'lobby') { this.pilot = null; this.slots = ''; } else if (key !== this.slots || (room.phase === 'active' && before === 'results')) { this.pilot = new Pilot(this.game.model, mine); this.slots = key; told.seated(mine); }
      if (before !== room.phase) told.phase(before); told.room();
    } else if (m.t === 'shapes') this.pilot?.shape(m.rev, m.w as T);
    else if (m.t === 'state') this.pilot?.hear(m as Extract<FromServer<T, S, R>, { t: 'state' }>);
    else if (m.t === 'ping') told.ping(m.from, m.what, m.x, m.z);
    else { told.note(m.reason === 'full' ? 'This room is full.' : m.reason === 'busy' ? 'The server has no room left. Try again later.' : m.reason === 'removed' ? 'The host took you out of the room.' : 'The game was updated. Reload the page.'); told.ended(); }
  };
  private readonly status = (s: Status) => {
    this.told.net(s === 'lost' ? 'Connection lost. Trying to get back to your bear…' : '');
    if (s === 'lost') this.told.note(this.room ? 'Connection lost. Trying again…' : 'The game server does not answer. Trying again…'); else if (s === 'elsewhere') { this.told.note('Your bear is played in another tab now.'); this.told.ended(); }
  };
}
