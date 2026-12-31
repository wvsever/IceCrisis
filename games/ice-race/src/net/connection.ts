import { Connection as Line, ticket as kept, type Status, type Talk } from '../../../../arctic-engine/net/connection.ts';
import { PROTOCOL, type FromClient, type FromServer } from './protocol.ts';

/** The boat waits only two seconds, so the first attempts follow quickly. */
const TALK: Talk<FromClient, FromServer> = {
  join: (race, name, token) => ({ t: 'join', v: PROTOCOL, race, name, token }), seat: (m) => (m.t === 'you' ? { code: m.race, token: m.token } : null), pause: (tries) => (tries < 8 ? 200 : 1000),
};
export type { Status };
/** The browser's connection to the server. Comes back by itself, to the same boat. */
export class Connection extends Line<FromClient, FromServer> { constructor(race: string | null, name: string, hear: (m: FromServer) => void, status: (s: Status) => void) { super(TALK, 'ice-race', race, name, hear, status); } }
/** What proves that this tab was in the race before. */
export const ticket = (race: string) => kept('ice-race', race);
