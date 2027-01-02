import type { Game } from './sim/game';
import type { Region } from './sim/level';
import type { V3 } from './sim/solid';

const middle = ({ min, max }: Region): V3 => [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
const apart = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Where the next goal lies: the one that `objective` of the level names, with the steps on the way. Change the two together. Null when there is none. */
export function goal(g: Game): V3 | null {
  if (g.ended) return null;
  const { level, pos, zone } = g, missing = level.power.levers.filter((id) => !g.levers.has(id));
  const lever = (id: string) => level.levers.find((l) => l.id === id)?.at ?? null, door = (id: string) => level.checkpoints.find((c) => c.id === id)?.spawn ?? null, heart = (id: string) => level.hearts.find((h) => h.id === id)?.at ?? null;
  const box = (id: string) => { const b = level.boxes.find((o) => o.id === id); return b ? middle(b) : null; };
  const nearest = (places: readonly (V3 | null)[]) => places.filter((p) => p !== null).sort((a, b) => apart(a, pos) - apart(b, pos))[0] ?? null;
  const cub = level.cub && (g.cub ? middle(level.cub.exit) : missing.length ? null : level.cub.at), next = missing[0];

  if (level.id === 3) {
    if (g.cub && pos[2] > -60) return door('bridge');
    if (cub || !next) return cub ?? null;
    if (next === 'breaker-boathouse') return zone === 'The Drift Ice' ? door('fishing-quay') : lever(next);
    if (zone !== 'The Supply Quay' && zone !== 'The Research Ship') return door('supply-quay');
    return next === 'breaker-stack' || zone === 'The Research Ship' ? lever(next) : door('ship');
  }
  if (level.id === 2) {
    if (cub || !next) return cub ?? null;
    const engine = missing.includes('breaker-engine'), bridge = missing.includes('breaker-bridge');
    // The top of the ice blocks beside the ship; the containers in the hold; the hatch.
    if (zone === 'The Frozen Sea' || !zone) return pos[2] < -24 ? door('lead') : [11.5, 6, 11.5];
    if (zone === 'The Cargo Hold') return !engine ? [2, 6.4, 31] : g.opened.has('gate-engine') ? box('gate-engine') : g.mode === 'grip' ? middle(level.plates[0]!) : box('crate');
    if (zone === 'The Engine Room' && engine) return lever('breaker-engine');
    if (zone === 'The Bridge' && bridge) return lever('breaker-bridge');
    if (zone === 'The Engine Room' || zone === 'The Shaft') return door('bridge');
    return engine ? [3, 9, 24] : bridge ? door('bridge') : pos[1] < 13 ? door('balcony') : lever('breaker-mast');
  }

  const has = (id: string) => g.carried.includes(id) || g.placed.includes(id), altar = level.altar ?? null;
  if (zone === 'The Broken Shore' || !zone) return door('cave');
  if (zone === 'Pump Station Nine') return missing.length ? nearest(missing.map(lever)) : has('heart-station') ? altar : heart('heart-station');
  if (zone === 'Hall of Weights' && !has('heart-weights')) return g.opened.has('gate-weights') ? heart('heart-weights') : g.levers.has('lever-cage') ? middle(level.plates.find((p) => !g.plates.has(p.id)) ?? level.plates[0]!) : lever('lever-cage');
  if (zone === 'The Drowned Passage' && !has('heart-water')) return pos[0] < 40 ? middle(level.water[2]!) : heart('heart-water');
  if (g.carried.length) return altar;
  if (g.placed.length >= 2) return box('gate-north');
  return nearest([has('heart-weights') ? null : door('weights'), has('heart-water') ? null : door('pool')]);
}

/** A player gets this many seconds to find a goal alone. */
export const PATIENCE = 45;
const SHOWN = 10, THERE = 4;
/** Decides when to show the way: when a goal takes long, or for a while when asked. */
export class Guide {
  private task = ''; private since = 0; private until = -1;
  ask(now: number) { this.until = now + SHOWN; }
  /** `now` is the time in the game. Gives what to show, or null: how far to turn to the right, in radians, and what to say. */
  show(g: Game, yaw: number): { turn: number; text: string } | null {
    const at = goal(g), now = g.time, task = g.objective(); if (now < this.since) { this.since = now; this.until = -1; }
    // By its words, as the nearest of several places may change while she walks.
    if (task !== this.task) { this.task = task; this.since = now; }
    if (!at || (now - this.since < PATIENCE && now > this.until)) return null;
    const x = at[0] - g.pos[0], z = at[2] - g.pos[2], far = Math.hypot(x, z), up = at[1] - g.pos[1]; if (far < THERE && Math.abs(up) < 2) return null;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return { turn: Math.atan2(z * s - x * c, x * s + z * c), text: `${Math.round(far)} m${up > 2.5 ? ', higher up' : up < -2.5 ? ', lower down' : ''}` };
  }
}
