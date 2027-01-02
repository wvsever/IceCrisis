import { turn } from '../core/angles.ts';
import { centre, depth, DT, floeOf, iceAt, TOP, type Field, type Floe } from './floes.ts';

/** What a player holds down in one tick, as one number: 6 bits of heading, then flags. */
export interface Input { /** Direction in the world, 0 is +z, or null to stand still. */ heading: number | null; jump: boolean; act: boolean; walk: boolean }
export const IDLE = 0;
const STEPS = 64, MOVE = 64, JUMP = 128, ACT = 256, WALK = 512;
export const encode = ({ heading, jump, act, walk }: Partial<Input>) =>
  (heading == null ? 0 : (Math.round((heading / (Math.PI * 2)) * STEPS) & (STEPS - 1)) | MOVE) | (jump ? JUMP : 0) | (act ? ACT : 0) | (walk ? WALK : 0);
export const decode = (key: number): Input => ({ heading: key & MOVE ? ((key & (STEPS - 1)) / STEPS) * Math.PI * 2 : null, jump: !!(key & JUMP), act: !!(key & ACT), walk: !!(key & WALK) });
export const isKey = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1024;

export type Mode = 'ground' | 'air' | 'swim' | 'climb' | 'out';
const MODES: readonly Mode[] = ['ground', 'air', 'swim', 'climb', 'out'];
/** A bear on foot. */
export interface Walker {
  x: number; y: number; z: number; /** On ice this is measured against the ice. */ vx: number; vy: number; vz: number; yaw: number;
  mode: Mode; /** Ticks in this mode. */ since: number; /** The ice that carries it, or 0. */ on: number;
  /** 0 to 100. */ stamina: number;
  /** While it climbs: the way per tick. */ cx: number; cz: number;
}
export interface Body { run: number; walk: number; swim: number; jump: number; climb: number; /** How far the paws reach out of the water. */ reach: number }
export const ADULT: Body = { run: 6.2, walk: 2.4, swim: 2.7, jump: 5, climb: 42, reach: 0.45 };
export const GRAVITY = 13, AFLOAT = -0.42;
/** How wide a gap a running adult clears, with something to spare. */
export const LEAP = 4.1;
const HANG = 0.15, STEP = 0.3;
/** A bear that has just run over the edge, or lost the ice under it, can still jump for this many ticks. */
const LATE = 7;

export const newWalker = (x: number, z: number, yaw: number, on: number): Walker => ({ x, y: TOP, z, vx: 0, vy: 0, vz: 0, yaw, mode: 'ground', since: 0, on, stamina: 100, cx: 0, cz: 0 });
const enter = (w: Walker, mode: Mode) => { w.mode = mode; w.since = 0; };

/** Moves one bear one tick on, with the ice where it is at `tick`. The caller decides about stamina and about who is out. */
export function walk(w: Walker, body: Body, key: number, field: Field, tick: number) {
  const { heading, jump, walk: slow } = decode(key), hx = heading === null ? 0 : Math.sin(heading), hz = heading === null ? 0 : Math.cos(heading);
  w.since++;
  if (w.mode === 'out') { w.vx *= 0.96; w.vz *= 0.96; w.x += w.vx * DT; w.z += w.vz * DT; keepOff(w, field, tick, 0.35); return; }
  const steer = (speed: number, grip: number) => {
    const dx = hx * speed - w.vx, dz = hz * speed - w.vz, l = Math.hypot(dx, dz), most = grip * DT, k = l > most ? most / l : 1;
    w.vx += dx * k; w.vz += dz * k;
    if (heading !== null) w.yaw = turn(w.yaw + turn(heading - w.yaw) * (1 - Math.exp(-(w.mode === 'swim' ? 5 : 11) * DT)));
  };

  if (w.mode === 'climb') {
    const f = floeOf(field, w.on);
    if (!f) { enter(w, 'swim'); w.on = 0; w.y = AFLOAT; w.vx = w.vz = 0; return; }
    const a = centre(field, f, tick - 1), b = centre(field, f, tick), part = w.since / body.climb;
    w.x += b.x - a.x + w.cx; w.z += b.z - a.z + w.cz; w.y = AFLOAT + (TOP - AFLOAT) * Math.min(1, part * 1.5);
    if (w.since >= body.climb) { w.y = TOP; w.vx = w.vz = 0; enter(w, 'ground'); }
    return;
  }

  if (w.mode === 'ground') {
    let f = floeOf(field, w.on);
    if (f) { const a = centre(field, f, tick - 1), b = centre(field, f, tick); w.x += b.x - a.x; w.z += b.z - a.z; }
    steer(slow ? body.walk : body.run, heading === null ? 26 : 30);
    w.x += w.vx * DT; w.z += w.vz * DT; w.y = TOP; around(w, field);
    if (jump && w.since > 6) { w.vy = body.jump; w.on = 0; enter(w, 'air'); return; }
    const c = f && centre(field, f, tick);
    if (!f || !c || depth(f, w.x - c.x, w.z - c.z).d < -HANG) f = iceAt(field, w.x, w.z, tick, HANG);
    if (f) w.on = f.id; else { w.on = 0; w.vy = 0; enter(w, 'air'); }
    return;
  }

  if (w.mode === 'air') {
    // Someone who has jumped is still going up by then, so this is never a second jump.
    if (jump && w.vy <= 0 && w.since <= LATE) { w.vy = body.jump; w.on = 0; enter(w, 'air'); return; }
    steer(heading === null ? 0 : slow ? body.walk : body.run, heading === null ? 1.5 : 8);
    const before = w.y; w.vy -= GRAVITY * DT; w.x += w.vx * DT; w.z += w.vz * DT; w.y += w.vy * DT; around(w, field);
    if (w.vy <= 0 && before >= TOP - STEP && w.y <= TOP) { const f = iceAt(field, w.x, w.z, tick, HANG); if (f) { w.y = TOP; w.vy = 0; w.on = f.id; enter(w, 'ground'); return; } }
    // Below the top, ice is a wall.
    if (w.y < TOP - STEP) keepOff(w, field, tick, 0.3);
    if (w.y <= AFLOAT) { w.y = AFLOAT; w.vy = 0; w.vx *= 0.4; w.vz *= 0.4; enter(w, 'swim'); }
    return;
  }

  steer(body.swim, 7); w.x += w.vx * DT; w.z += w.vz * DT; w.y = AFLOAT;
  // Swimming against the ice, or a jump beside it, gets a bear out. Between two pieces it is the one it swims to.
  const into = (o: Side) => -(hx * o.nx + hz * o.nz);
  for (const wall of keepOff(w, field, tick, body.reach).sort((a, b) => into(b) - into(a))) {
    if (w.since <= 12 || !(into(wall) > 0.35 || jump)) break;
    // Straight in, or at a corner towards the middle, where the ice gets wider.
    const c = centre(field, wall.floe, tick), l = Math.hypot(c.x - w.x, c.z - w.z) || 1, far = body.reach + INSIDE, ways = [[-wall.nx * far, -wall.nz * far], [((c.x - w.x) / l) * (far + CORNER), ((c.z - w.z) / l) * (far + CORNER)]] as const;
    const way = ways.find(([x, z]) => depth(wall.floe, w.x + x - c.x, w.z + z - c.z).d > 0.2); if (!way) continue;
    w.on = wall.floe.id; w.cx = way[0] / body.climb; w.cz = way[1] / body.climb; w.vx = w.vz = 0; w.yaw = Math.atan2(way[0], way[1]); enter(w, 'climb');
    break;
  }
}
/** How far over the edge a climb ends, and how much further at a corner. */ const INSIDE = 0.75, CORNER = 0.9;
/** How far the edge was from the bear when it began to climb. */
export function edgeAhead(w: Pick<Walker, 'cx' | 'cz'>, climbs: number): number { const beyond = Math.hypot(w.cx, w.cz) * climbs - INSIDE; return beyond > CORNER ? beyond - CORNER : beyond; }
interface Side { floe: Floe; /** The way out, over the edge. */ nx: number; nz: number }
/** Leads a bear around a hummock instead of through it. */
function around(w: Walker, field: Field) {
  for (const k of field.rocks ?? []) {
    const dx = w.x - k.x, dz = w.z - k.z, l = Math.hypot(dx, dz) || 1e-6, r = k.r + 0.45; if (l >= r) continue;
    const nx = dx / l, nz = dz / l, into = -(w.vx * nx + w.vz * nz), side = w.vx * nz - w.vz * nx >= 0 ? 1 : -1;
    w.x += nx * (r - l); w.z += nz * (r - l); if (into > 0) { w.x += nz * side * into * DT * 0.8; w.z -= nx * side * into * DT * 0.8; }
  }
}
/** Keeps someone in the water outside the ice. Returns the ice it touches. */
function keepOff(w: Walker, field: Field, tick: number, reach: number): Side[] {
  const hit: Side[] = [];
  for (const floe of field.floes) {
    const c = centre(field, floe, tick), lx = w.x - c.x, lz = w.z - c.z, r = floe.r * floe.scale + reach + 0.06;
    if (lx * lx + lz * lz > r * r) continue;
    const { d, nx, nz } = depth(floe, lx, lz); if (d < -reach - 0.05) continue;
    if (d > -reach) { w.x += nx * (d + reach); w.z += nz * (d + reach); const into = w.vx * nx + w.vz * nz; if (into < 0) { w.vx -= nx * into; w.vz -= nz * into; } }
    hit.push({ floe, nx, nz });
  }
  return hit;
}

/**
 * Bears never block or push each other: one that walks into another is led gently around it. Two that stand in the same
 * place step apart, but never towards an edge, so nobody can be pushed into the water.
 */
export function makeRoom(all: readonly Walker[], keys: readonly number[], field: Field, tick: number) {
  const moves = all.map((w, n) => {
    const still = !(keys[n]! & MOVE); if (w.mode === 'out' || w.mode === 'climb' || (still && w.mode !== 'ground')) return null;
    let x = 0, z = 0;
    all.forEach((o, k) => { if (o === w || o.mode === 'out') return; const dx = w.x - o.x || (n < k ? 0.01 : -0.01), dz = w.z - o.z, l = Math.hypot(dx, dz); if (l < 1.3 && Math.abs(w.y - o.y) < 0.8) { const s = ((1.3 - l) / l) * (still ? 0.8 : 1.6) * DT; x += dx * Math.min(s, 0.03 / l); z += dz * Math.min(s, 0.03 / l); } });
    if (still && (x || z)) { const f = floeOf(field, w.on), c = f && centre(field, f, tick); if (!f || !c || depth(f, w.x + x - c.x, w.z + z - c.z).d < 1) return null; }
    return { x, z };
  });
  moves.forEach((m, n) => { if (m) { all[n]!.x += m.x; all[n]!.z += m.z; } });
}

const round = (v: number) => Math.round(v * 1000) / 1000;
export const packWalker = (w: Walker): number[] => [round(w.x), round(w.y), round(w.z), round(w.vx), round(w.vy), round(w.vz), round(w.yaw), MODES.indexOf(w.mode), w.since, w.on, Math.round(w.stamina * 10) / 10, round(w.cx * 60) / 60, round(w.cz * 60) / 60];
export const unpackWalker = (p: readonly number[]): Walker => ({ x: p[0]!, y: p[1]!, z: p[2]!, vx: p[3]!, vy: p[4]!, vz: p[5]!, yaw: p[6]!, mode: MODES[p[7]!]!, since: p[8]!, on: p[9]!, stamina: p[10]!, cx: p[11]!, cz: p[12]! });
