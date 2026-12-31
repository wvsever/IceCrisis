/** What the server and the browsers say to each other, as JSON over one WebSocket. */
export interface Player { id: number; name: string; color: number; /** The course and the 3D models are in; only then can they race. */ ready: boolean; online: boolean; /** Driven by the server. */ computer?: boolean }
export interface Result { id: number; name: string; color: number; /** Seconds, or null when they did not finish. */ time: number | null }
export type Phase = 'lobby' | 'race' | 'results';

export type FromClient =
  | { t: 'join'; race: string | null; name: string; token: string | null }
  /** This course has been drawn and can be raced. */
  | { t: 'ready'; course: string }
  /** The course that the host wants. */
  | { t: 'course'; course: string }
  | { t: 'start' }
  /** How many computer bears the host wants. */
  | { t: 'computers'; count: number }
  /** Keys for ticks in a row; `seq` numbers the last one since `era` began. */
  | { t: 'keys'; era: number; seq: number; keys: number[] };

export type FromServer =
  | { t: 'you'; id: number; token: string; race: string; /** Addresses others can use, for a host who opened the game as localhost. */ addresses: string[] }
  | { t: 'room'; /** Goes up when the browser has to number its keys from the start: with a new race or connection. */ era: number; phase: Phase; host: number; /** How many computer bears the host asked for; fewer race when there is no room. */ computers: number; course: string; players: Player[]; results: Result[]; /** Player number of each boat in the race. */ grid: number[] }
  /** `ack` is the number of the last keys of this player that are in the state. */
  | { t: 'state'; tick: number; ack: number; boats: number[][]; fish: number[]; seed: number; great: number[]; keys: number[] }
  | { t: 'refused'; reason: 'full' | 'busy' };

/** Closed because the same player opened the race somewhere else. */
export const TAKEN_OVER = 4001, REFUSED = 4002;
export const COLORS = [0xff5a36, 0x1f7ae0, 0xffc21a, 0x17a673, 0xc13bd6, 0xf2f5f7, 0x20262b, 0xff8fc0] as const;
export const NAME_LENGTH = 16;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const isCode = (v: unknown): v is string => typeof v === 'string' && v.length === 5 && [...v].every((c) => LETTERS.includes(c));
export const makeCode = (random: (max: number) => number) => Array.from({ length: 5 }, () => LETTERS[random(LETTERS.length)]).join('');
export const cleanName = (v: unknown) => (typeof v === 'string' ? [...v.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, NAME_LENGTH).join('').trim() : '');
