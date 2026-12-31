/** What every game means by a room code, a player's name and a connection that the server closes for a reason. */

/** Closed because the same player opened the game somewhere else. */
export const TAKEN_OVER = 4001, REFUSED = 4002;
export const NAME_LENGTH = 16;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const isCode = (v: unknown): v is string => typeof v === 'string' && v.length === 5 && [...v].every((c) => LETTERS.includes(c));
export const makeCode = (random: (max: number) => number) => Array.from({ length: 5 }, () => LETTERS[random(LETTERS.length)]).join('');
export const cleanName = (v: unknown) => (typeof v === 'string' ? [...v.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, NAME_LENGTH).join('').trim() : '');
