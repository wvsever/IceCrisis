/** What the server and the browsers say to each other, as JSON over one WebSocket. The same for every game that uses these rooms; `W` is what a game packs into it. */
export const PROTOCOL = 2;
export { cleanName, isCode, makeCode, NAME_LENGTH, REFUSED, TAKEN_OVER } from './names.ts';
export type Phase = 'lobby' | 'active' | 'results';
export const PINGS = ['regroup', 'help', 'danger', 'safe', 'found'] as const;
export type Ping = (typeof PINGS)[number];
/** Each bear has a sign as well as a colour, so nobody has to tell the colours apart. */
export const MARKS = [{ color: '#ff6b3d', sign: '●' }, { color: '#4aa8ff', sign: '▲' }, { color: '#ffc93d', sign: '■' }, { color: '#35c98a', sign: '◆' }, { color: '#d487ff', sign: '★' }, { color: '#f4f7f9', sign: '✚' }, { color: '#ff8fc0', sign: '♥' }, { color: '#9fe3ec', sign: '⬟' }] as const;

export interface Player { id: number; name: string; mark: number; ready: boolean; online: boolean; bot: boolean; /** Watches the running game. */ watching: boolean }
export type FromClient =
  | { t: 'join'; v: number; code: string | null; name: string; token: string | null }
  /** In games with courses: this one has been loaded, and the one that the host wants. */
  | { t: 'loaded'; course: string } | { t: 'course'; course: string }
  | { t: 'ready'; on: boolean } | { t: 'bots'; count: number } | { t: 'start' } | { t: 'lobby' } /** Everyone who plays is out; the host does not want to watch the rest. */ | { t: 'skip' } /** The host sends someone out of the room. */ | { t: 'remove'; id: number }
  /** Keys for ticks in a row; `seq` numbers the last one since `era` began. */
  | { t: 'keys'; era: number; seq: number; keys: number[] } | { t: 'ping'; what: Ping };
export interface StateMessage<S> { t: 'state'; tick: number; ack: number; /** Which shapes it goes with. */ rev: number; /** What each bear did last. */ keys: number[]; /** The computer plays the bear of whoever gets this, until a key is pressed. */ minded: boolean; w: S }
export type FromServer<T = unknown, S = unknown, R = unknown> =
  | { t: 'you'; id: number; token: string; code: string }
  | { t: 'room'; /** Goes up when the browser has to number its keys from the start: with a new game or connection. */ era: number; phase: Phase; host: number; bots: number; /** Only in games with something to choose. */ course?: string; players: Player[]; /** Player number of each bear in the game. */ slots: number[]; result: R | null }
  | { t: 'shapes'; rev: number; w: T } | StateMessage<S>
  | { t: 'ping'; from: number; what: Ping; x: number; z: number }
  | { t: 'refused'; reason: 'full' | 'busy' | 'version' | 'removed' };
