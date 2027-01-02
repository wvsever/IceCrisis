import { glacier } from './glacier';
import { harbour } from './harbour';
import type { Icicle, Level } from './level';
import { ship } from './ship';
import { contains, overlaps, raycast, type Box, type V3 } from './solid';

export const DT = 1 / 60;
export const TUNE = {
  gravity: 21, run: 5.8, accel: 34, airAccel: 14, jump: 8.1, radius: 0.5, height: 1.2, step: 0.45,
  coyote: 0.12, buffer: 0.14, reachLow: 0.5, reachHigh: 2.15, hang: 1.45, climbTime: 0.75, shimmy: 1.7,
  /** Land that rises more than this for each metre lets nobody up, and she slides down it. */ steep: 1.7,
  swim: 3.6, swimDepth: 0.86, air: 26, push: 1.0, roarTime: 1.3, roarReach: 12, stun: 6, sight: 2.5, caught: 0.9,
};

export const LEVELS = [glacier, ship, harbour];
/** What she stands on where the land itself carries her. */
const LAND: Box = { kind: 'land', min: [0, 0, 0], max: [0, 0, 0], on: true };

export interface Input { /** Wanted direction in the world, length at most one. */ x: number; z: number; jump: boolean; act: boolean; roar: boolean }
export const REST: Input = { x: 0, z: 0, jump: false, act: false, roar: false };

export type Mode = 'ground' | 'air' | 'hang' | 'climb' | 'swim' | 'grip' | 'dead' | 'end';
export type Event =
  | { type: 'jump' | 'land' | 'grab' | 'climb' | 'splash' | 'surface' | 'roar' | 'push' | 'gust' | 'finale' | 'spotted' | 'stun' | 'powerdown' | 'cub' }
  | { type: 'lever' | 'crack' | 'crumble' | 'plate' | 'stone' | 'checkpoint' | 'zone' | 'icicle' | 'gate'; id: string; at?: V3 }
  | { type: 'fish' | 'heart' | 'place'; id: string; at: V3 }
  | { type: 'death'; cause: 'air' | 'steam' | 'drone' | 'ice' | 'fall' };

export interface Save { /** Missing in saves from before there were two levels. */ level?: number; cub?: boolean; checkpoint: string; hearts: string[]; placed: string[]; levers: string[]; stones: string[]; fish: number[]; opened: string[]; blocks: Record<string, V3>; time: number }

export interface DroneState { at: V3; leg: number; stun: number; sees: number }
interface Crumble { box: Box; time: number }
interface IcicleState extends Icicle { state: 'hang' | 'shake' | 'fall' | 'gone'; time: number; y: number }

const len = Math.hypot;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Turns an angle towards another by at most `step`. */
export function turn(from: number, to: number, step: number) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + clamp(d, -step, step);
}

/** The rules of the game. It knows nothing about pictures, sound or the browser, and the same input gives the same run. */
export class Game {
  readonly level: Level;
  readonly pos: V3;
  readonly vel: V3 = [0, 0, 0];
  yaw = 0;
  mode: Mode = 'ground';
  /** Seconds in the current mode. */
  modeTime = 0;
  time = 0;
  air = TUNE.air;
  under = false;
  roaring = 0;
  /** 0 to 1: how sure the drones are. */
  alarm = 0;
  /** Direction of the wall she hangs on, or of the block she holds. */
  wall: [number, number] = [0, 1];
  climbFrom: V3 = [0, 0, 0];
  climbTo: V3 = [0, 0, 0];
  carried: string[] = [];
  placed: string[] = [];
  levers = new Set<string>();
  stones = new Set<string>();
  fish = new Set<number>();
  opened = new Set<string>();
  plates = new Set<string>();
  checkpoint: string;
  /** Her cub is free and follows her. */
  cub = false;
  /** Where she was over the last moments, newest last: the cub walks there. */
  readonly trail: { at: V3; yaw: number; mode: Mode }[] = [];
  zone = '';
  drones: DroneState[];
  icicles: IcicleState[];
  crumbles: Crumble[];
  /** Gates sink into the floor; 0 shut, 1 open. */
  gates = new Map<string, number>();
  /** The block being moved: direction and seconds left. */
  shove: { box: Box; dir: V3; time: number } | null = null;
  held: Box | null = null;
  events: Event[] = [];
  ended = false;

  private was: Input = REST;
  private coyote = 0;
  private buffer = 0;
  private noGrab = 0;
  /** She was asked to let go while the block still slides. */
  private letGo = false;
  /** The wall she runs into, and how often she has climbed: the hint about climbing stops once she knows. */
  private pressing: [number, number] | null = null;
  private climbs = 0;
  private roared = false;
  private readonly byId = new Map<string, Box>();

  private floor: Box | null = null;

  constructor(save?: Save | null, level = save?.level ?? 1) {
    this.level = LEVELS[level - 1]!();
    this.pos = [...this.level.start];
    this.checkpoint = this.level.checkpoints[0]!.id;
    this.zone = this.level.zones.find((z) => contains(z.min, z.max, this.pos))?.name ?? '';
    this.drones = this.level.drones.map((d) => ({ at: [...d.path[0]!], leg: 0, stun: 0, sees: 0 }));
    this.icicles = this.level.icicles.map((i) => ({ ...i, state: 'hang', time: 0, y: i.at[1] }));
    this.crumbles = this.level.boxes.filter((b) => b.kind === 'crumble').map((box) => ({ box, time: -1 }));
    for (const b of this.level.boxes) if (b.id) this.byId.set(b.id, b);
    if (save) this.restore(save);
  }

  box(id: string): Box { return this.byId.get(id)!; }
  get powerOff() { return this.level.power.levers.every((v) => this.levers.has(v)); }
  /** What she stands on. */
  get footing() { return this.floor?.kind; }
  get hearts() { return [...this.carried, ...this.placed]; }

  /** Moves the game forward by one sixtieth of a second. */
  step(input: Input) {
    const pressed = { jump: input.jump && !this.was.jump, act: input.act && !this.was.act, roar: input.roar && !this.was.roar };
    this.was = { ...input };
    this.time += DT;
    this.modeTime += DT;
    this.noGrab = Math.max(0, this.noGrab - DT);
    this.buffer = pressed.jump ? TUNE.buffer : Math.max(0, this.buffer - DT);
    this.world();
    if (this.mode === 'end') return;
    if (this.mode === 'dead') { if (this.modeTime > 1.1) this.respawn(); return; }

    this.roaring = Math.max(0, this.roaring - DT);
    if (pressed.roar && this.roaring === 0 && !this.under && this.mode !== 'climb' && this.mode !== 'hang') this.roar();

    // What she holds on to may be moving.
    const carried = (this.mode === 'hang' || this.mode === 'climb') && this.held?.delta;
    if (carried) for (const a of [0, 1, 2] as const) { this.pos[a] += carried[a]; this.climbFrom[a] += carried[a]; this.climbTo[a] += carried[a]; }

    if (this.mode === 'climb') this.climb();
    else if (this.mode === 'hang') this.hang(input, pressed.jump);
    else if (this.mode === 'grip') this.grip(input, pressed);
    else if (this.mode === 'swim') this.swim(input, pressed.jump);
    else this.move(input, pressed.act);
    this.touch();
    if (this.cub) { this.trail.push({ at: [...this.pos], yaw: this.yaw, mode: this.mode }); if (this.trail.length > 55) this.trail.shift(); }
  }

  // ---- The bear ----

  private set(mode: Mode) { if (this.mode !== mode) { this.mode = mode; this.modeTime = 0; } }
  private bounds(p: V3 = this.pos, h = TUNE.height): [V3, V3] {
    const r = TUNE.radius;
    return [[p[0] - r, p[1], p[2] - r], [p[0] + r, p[1] + h, p[2] + r]];
  }
  free(p: V3, h = TUNE.height, except?: Box) {
    const [min, max] = this.bounds(p, h);
    if (this.land(p[0], p[2]) > p[1] + TUNE.step) return false;
    return !this.near(p[0], p[2]).some((b) => b !== except && overlaps(b, min, max));
  }

  /** The boxes that can matter within two metres of a place. What was measured in the harbour never moves, so it is sorted once by squares of eight metres. */
  private near(x: number, z: number): readonly Box[] {
    const { boxes, land } = this.level; if (!land) return boxes;
    const i = Math.floor(x / 8), j = Math.floor(z / 8), key = `${i},${j}`; let some = this.squares.get(key);
    if (!some) this.squares.set(key, some = boxes.filter((b) => !b.of || (b.max[0] > i * 8 - 2 && b.min[0] < i * 8 + 10 && b.max[2] > j * 8 - 2 && b.min[2] < j * 8 + 10)));
    return some;
  }
  private readonly squares = new Map<string, Box[]>();
  /** Height of the land, far below everything where a level has none. */
  private land(x: number, z: number) { return this.level.land?.at(x, z) ?? -Infinity; }

  private move(input: Input, act: boolean) {
    const { pos, vel } = this, grounded = this.mode === 'ground';
    const slow = this.roaring > 0.5 ? 0.35 : 1, gust = this.gust(), belt = grounded && !this.powerOff ? this.floor?.belt : undefined;
    const wx = input.x * TUNE.run * slow + gust[0] + (belt?.[0] ?? 0), wz = input.z * TUNE.run * slow + gust[2] + (belt?.[2] ?? 0);
    const a = (grounded ? TUNE.accel : TUNE.airAccel) * DT, dx = wx - vel[0], dz = wz - vel[2], d = len(dx, dz);
    if (d > 0) { const k = Math.min(1, a / d); vel[0] += dx * k; vel[2] += dz * k; }
    if (len(input.x, input.z) > 0.1) this.yaw = turn(this.yaw, Math.atan2(input.x, input.z), (grounded ? 11 : 6) * DT);

    this.coyote = grounded ? TUNE.coyote : Math.max(0, this.coyote - DT);
    if (this.buffer > 0 && this.coyote > 0) {
      vel[1] = TUNE.jump; this.buffer = 0; this.coyote = 0;
      this.set('air'); this.events.push({ type: 'jump' });
    }
    if (act && grounded && this.useNearby()) return;

    vel[1] -= TUNE.gravity * DT;
    // Letting go of jump early gives a lower jump.
    if (vel[1] > 3 && !input.jump && this.mode === 'air') vel[1] -= TUNE.gravity * 0.9 * DT;
    vel[1] = Math.max(vel[1], -24);
    const landed = this.slide(this.mode === 'ground');
    if (landed) {
      if (this.mode === 'air' && this.modeTime > 0.1) this.events.push({ type: 'land' });
      this.set('ground');
    } else if (this.mode === 'ground') this.set('air');

    if (this.enterWater()) return;
    if (this.mode === 'air' && vel[1] < 4.5) this.tryGrab(input);
    if (pos[1] < -30) this.die('fall');
  }

  /** How hard the wind pushes her now: nothing between gusts, and nothing behind shelter. */
  gust(): V3 {
    const w = this.level.wind;
    if (!w || !contains(w.min, w.max, this.pos) || this.blowing() <= 0) return [0, 0, 0];
    const l = len(w.push[0], w.push[2]), from: V3 = [-w.push[0] / l, 0, -w.push[2] / l];
    if (raycast(this.level.boxes, [this.pos[0], this.pos[1] + 0.7, this.pos[2]], from, 5) < 5) return [0, 0, 0];
    const k = this.blowing();
    return [w.push[0] * k, 0, w.push[2] * k];
  }
  /** 0 to 1: the strength of the gust; below zero it is about to come. */
  blowing(): number {
    const w = this.level.wind;
    if (!w) return 0;
    const t = this.time % w.period, left = w.period - t;
    if (t < w.blow) return clamp(Math.min(t, w.blow - t) * 2.5, 0, 1);
    return left < 1 ? -1 : 0;
  }

  /** Moves by the velocity with collisions. Returns whether something is underfoot. */
  private slide(steps: boolean): boolean {
    const { pos, vel } = this;
    // A lift takes her along both ways.
    if (this.floor?.delta?.[1]) { pos[1] += this.floor.delta[1]; if (!this.free(pos)) pos[1] -= this.floor.delta[1]; }
    this.floor = null;
    this.pressing = null;
    for (const axis of [0, 2] as const) {
      const before = pos[axis];
      pos[axis] += vel[axis] * DT;
      if (this.level.land && vel[axis] && !this.uphill(axis, before)) { pos[axis] = before; vel[axis] = 0; continue; }
      const hit = this.hits();
      if (!hit.length) continue;
      const top = Math.max(...hit.map((b) => b.max[1]));
      if (steps && top - pos[1] <= TUNE.step && this.free([pos[0], top + 0.001, pos[2]])) { pos[1] = top + 0.001; continue; }
      const edge = vel[axis] > 0 ? Math.min(...hit.map((b) => b.min[axis])) - TUNE.radius - 1e-4 : Math.max(...hit.map((b) => b.max[axis])) + TUNE.radius + 1e-4;
      // Never throw her far: something that moved into her pushes her out over several steps.
      pos[axis] = Math.abs(edge - before) < 0.4 ? edge : before;
      if (!this.free(pos)) pos[axis] = before;
      if (Math.abs(vel[axis]) > 0.3) this.pressing = axis ? [0, Math.sign(vel[axis])] : [Math.sign(vel[axis]), 0];
      vel[axis] = 0;
    }
    const height = pos[1];
    pos[1] += vel[1] * DT;
    const hit = this.hits(), land = this.land(pos[0], pos[2]);
    // She keeps to land that falls away under her feet, as long as no box stands higher.
    if (vel[1] <= 0 && pos[1] - land < (steps ? 0.3 : 0) && !hit.some((b) => b.max[1] > land && b.max[1] - pos[1] <= 1)) {
      pos[1] = land; this.floor = LAND;
      const [dx, dz] = this.slope(); if (len(dx, dz) <= TUNE.steep) { vel[1] = 0; return true; }
      // Too steep to stand: down she goes.
      const l = len(dx, dz); vel[0] = (-dx / l) * 4; vel[2] = (-dz / l) * 4; vel[1] = -2; return false;
    }
    if (!hit.length) return false;
    if (vel[1] <= 0) {
      const ground = hit.reduce((a, b) => (b.max[1] > a.max[1] ? b : a));
      if (ground.max[1] - pos[1] > 1) { pos[1] = height; vel[1] = 0; return true; }
      pos[1] = ground.max[1] + 1e-4;
      vel[1] = 0;
      this.floor = ground;
      if (ground.delta) { pos[0] += ground.delta[0]; pos[2] += ground.delta[2]; }
      const crumble = this.crumbles.find((c) => c.box === ground);
      if (crumble && crumble.time < 0) { crumble.time = 0; this.events.push({ type: 'crumble', id: ground.id! }); }
      return true;
    }
    pos[1] = Math.min(...hit.map((b) => b.min[1])) - TUNE.height - 1e-4;
    vel[1] = 0;
    return false;
  }
  /** How much the land rises here for each metre to the east and to the south. */
  private slope(): [number, number] { const [x, , z] = this.pos, e = 0.4; return [(this.land(x + e, z) - this.land(x - e, z)) / (2 * e), (this.land(x, z + e) - this.land(x, z - e)) / (2 * e)]; }
  /** Lifts her onto the land after a step along `axis` from `before`. False where it is too steep, or something is in the way. */
  private uphill(axis: 0 | 2, before: number): boolean {
    const { pos } = this, height = this.land(pos[0], pos[2]), rise = height - pos[1]; if (rise <= 0) return true;
    const was = axis ? this.land(pos[0], before) : this.land(before, pos[2]);
    if (rise > TUNE.step || height - was > TUNE.steep * Math.abs(pos[axis] - before) + 1e-6 || !this.free([pos[0], height + 1e-4, pos[2]])) return false;
    pos[1] = height; return true;
  }
  private hits() { const [min, max] = this.bounds(); return this.near(this.pos[0], this.pos[2]).filter((b) => overlaps(b, min, max)); }

  /** Where a wall straight ahead has a top edge she can hold. */
  private ledge(dir: [number, number], x = this.pos[0], z = this.pos[2], low = TUNE.reachLow, high = TUNE.reachHigh): Box | null {
    const px = x + dir[0] * (TUNE.radius + 0.3), pz = z + dir[1] * (TUNE.radius + 0.3), y = this.pos[1];
    let best: Box | null = null;
    for (const b of this.near(x, z)) {
      if (!b.on || b.kind === 'cage' || b.kind === 'gate' || b.kind === 'cracked') continue;
      if (px <= b.min[0] || px >= b.max[0] || pz <= b.min[2] || pz >= b.max[2]) continue;
      const rise = b.max[1] - y;
      if (rise < low || rise > high || (best && best.max[1] >= b.max[1])) continue;
      if (this.free([x + dir[0] * (TUNE.radius * 2 + 0.15), b.max[1] + 0.02, z + dir[1] * (TUNE.radius * 2 + 0.15)])) best = b;
    }
    return best;
  }
  private tryGrab(input: Input): boolean {
    if (this.noGrab > 0) return false;
    const wants = len(input.x, input.z) > 0.2, fx = wants ? input.x : Math.sin(this.yaw), fz = wants ? input.z : Math.cos(this.yaw);
    const dir: [number, number] = Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
    // When something beside the edge is in her way, she shuffles aside by up to half a metre.
    let edge: Box | null = null, aside = 0;
    for (const s of [0, 0.25, -0.25, 0.5, -0.5]) {
      const x = this.pos[0] + dir[1] * s, z = this.pos[2] + dir[0] * s;
      if (s && !this.free([x, this.pos[1], z])) continue;
      edge = this.ledge(dir, x, z); aside = s;
      if (edge) break;
    }
    if (!edge) return false;
    const { pos, vel } = this, axis = dir[0] ? 0 : 2, s = dir[0] + dir[1];
    const face = s > 0 ? edge.min[axis] : edge.max[axis];
    const at: V3 = [pos[0] + dir[1] * aside, pos[1], pos[2] + dir[0] * aside];
    at[axis] = face - s * (TUNE.radius + 0.01);
    if (Math.abs(at[axis] - pos[axis]) > 0.45) return false;
    at[1] = Math.max(pos[1], edge.max[1] - TUNE.hang);
    if (!this.free(at)) at[1] = pos[1];
    if (!this.free(at)) return false;
    pos[0] = at[0]; pos[1] = at[1]; pos[2] = at[2];
    vel[0] = vel[1] = vel[2] = 0;
    this.wall = dir;
    this.yaw = Math.atan2(dir[0], dir[1]);
    this.held = edge;
    this.under = false;
    if (edge.max[1] - pos[1] < 1.2) this.startClimb(edge);
    else { this.set('hang'); this.events.push({ type: 'grab' }); }
    return true;
  }
  private startClimb(edge: Box) {
    this.climbFrom = [...this.pos];
    this.climbTo = [this.pos[0] + this.wall[0] * (TUNE.radius * 2 + 0.15), edge.max[1] + 0.001, this.pos[2] + this.wall[1] * (TUNE.radius * 2 + 0.15)];
    this.set('climb');
    this.climbs++;
    this.modeTime = 0;
    this.events.push({ type: 'climb' });
  }
  private hang(input: Input, jump: boolean) {
    const edge = this.held!, [dx, dz] = this.wall, toward = input.x * dx + input.z * dz, side = input.x * dz - input.z * dx;
    if (!edge.on) { this.held = null; this.set('air'); return; }
    if (jump && toward < -0.4) {
      this.vel[0] = -dx * 5.6; this.vel[2] = -dz * 5.6; this.vel[1] = 7.4;
      this.yaw = Math.atan2(-dx, -dz); this.noGrab = 0.25; this.set('air'); this.events.push({ type: 'jump' });
    } else if (this.modeTime > 0.18 && (toward > 0.55 || jump)) this.startClimb(edge);
    else if (this.modeTime > 0.3 && toward < -0.75) { this.noGrab = 0.5; this.set('air'); }
    else if (Math.abs(side) > 0.35) {
      const s = Math.sign(side) * TUNE.shimmy * DT, x = this.pos[0] + dz * s, z = this.pos[2] - dx * s;
      const rise = edge.max[1] - this.pos[1], next = this.ledge(this.wall, x, z, rise - 0.05, rise + 0.05);
      if (next && this.free([x, this.pos[1], z])) { this.pos[0] = x; this.pos[2] = z; this.held = next; }
    }
  }
  private climb() {
    const t = clamp(this.modeTime / TUNE.climbTime, 0, 1), up = clamp(t / 0.7, 0, 1), over = clamp((t - 0.45) / 0.55, 0, 1), ease = (v: number) => v * v * (3 - 2 * v);
    for (const a of [0, 1, 2] as const) this.pos[a] = this.climbFrom[a] + (this.climbTo[a] - this.climbFrom[a]) * ease(a === 1 ? up : over);
    if (t < 1) return;
    this.held = null;
    this.vel[0] = this.vel[1] = this.vel[2] = 0;
    this.set('ground');
  }

  // ---- Water ----

  waterAt(p: V3) { return this.level.water.find((w) => contains(w.min, [w.max[0], w.max[1] + 2, w.max[2]], p)); }
  private enterWater(): boolean {
    const water = this.waterAt(this.pos);
    if (!water || this.pos[1] > water.max[1] - TUNE.swimDepth) return false;
    this.events.push({ type: 'splash' });
    this.vel[1] *= 0.35;
    this.under = false;
    this.set('swim');
    return true;
  }
  private swim(input: Input, jump: boolean) {
    const { pos, vel } = this, water = this.waterAt(pos);
    if (!water) { this.under = false; this.set('air'); return; }
    // Drifting ice shoves her aside instead of going over her.
    for (const b of this.hits()) if (b.delta) { pos[0] += b.delta[0] * 1.5; pos[2] += b.delta[2] * 1.5; }
    const float = water.max[1] - TUNE.swimDepth, deep = pos[1] < float - 0.35;
    if (input.act && !this.under) { this.under = true; this.events.push({ type: 'splash' }); }
    if (this.under && !input.act && !deep) { this.under = false; this.events.push({ type: 'surface' }); }
    const want = this.under ? (input.act ? -3 : input.jump ? 3.4 : 0.9) : clamp((float - pos[1]) * 5, -2, 3.4);
    vel[1] += (want - vel[1]) * Math.min(1, 6 * DT);
    const k = Math.min(1, 5 * DT);
    vel[0] += (input.x * TUNE.swim - vel[0]) * k;
    vel[2] += (input.z * TUNE.swim - vel[2]) * k;
    if (len(input.x, input.z) > 0.1) this.yaw = turn(this.yaw, Math.atan2(input.x, input.z), 5 * DT);
    if (!this.under && jump) {
      vel[1] = 6.6; pos[1] += 0.3; this.set('air'); this.noGrab = 0; this.events.push({ type: 'jump' });
      if (!this.free(pos)) pos[1] -= 0.3;
      return;
    }
    const stands = this.slide(false);
    if (!this.under && stands && pos[1] > float + 0.05) this.set('ground');
    const head = pos[1] + 0.95 > water.max[1] - 0.02 && !deep;
    this.air = head ? Math.min(TUNE.air, this.air + 12 * DT) : this.air - DT;
    if (this.air <= 0) { this.die('air'); return; }
    if (!this.under && len(input.x, input.z) > 0.4) this.tryGrab(input);
  }

  // ---- Things she can use ----

  /** What the action button would do here, for the hint. */
  hint(): { id: string; text: string } | null {
    if (this.mode === 'hang') return { id: 'climb', text: 'Up to climb, sideways to move along' };
    if (this.mode === 'swim') return this.under ? { id: 'up', text: 'Swim up' } : { id: 'dive', text: 'Hold to dive' };
    if (this.mode === 'grip') return { id: 'grip', text: 'Move to push or pull. Press again to let go' };
    if (this.mode !== 'ground') return null;
    const lever = this.nearLever();
    if (lever) return { id: lever.id, text: lever.hint };
    if (this.atAltar()) return { id: 'altar', text: this.carried.length > 1 ? 'Place the ice hearts' : 'Place the ice heart' };
    if (this.nearBlock()) return { id: 'block', text: 'Grip the block' };
    if (this.level.boxes.some((b) => b.on && b.kind === 'cracked' && this.reach(b) < 6)) return { id: 'roar', text: 'Roar to shatter the thin ice' };
    if (!this.roared && this.drones.some((d) => d.stun === 0 && !this.powerOff && d.at[1] > this.pos[1] && len(d.at[0] - this.pos[0], d.at[1] - this.pos[1], d.at[2] - this.pos[2]) < TUNE.roarReach - 1)) return { id: 'drone', text: 'Roar to stun the drone' };
    if (this.climbs < 3 && this.pressing && this.ledge(this.pressing, this.pos[0], this.pos[2], TUNE.step + 0.05, 3.4)) return { id: 'ledge', text: 'Jump and hold W to climb up' };
    const w = this.level.wind;
    if (w && this.blowing() !== 0 && contains(w.min, w.max, this.pos)) return { id: 'wind', text: this.blowing() < 0 ? 'A gust is coming. Get behind something' : 'Hold on' };
    return null;
  }
  private nearLever() { return this.level.levers.find((l) => !this.levers.has(l.id) && Math.abs(l.at[1] - this.pos[1]) < 1.2 && len(l.at[0] - this.pos[0], l.at[2] - this.pos[2]) < 2.1); }
  private finish() { this.ended = true; this.vel[0] = this.vel[1] = this.vel[2] = 0; this.set('end'); this.events.push({ type: 'finale' }); }
  private atAltar() { const a = this.level.altar; return !!a && this.carried.length > 0 && len(a[0] - this.pos[0], a[2] - this.pos[2]) < 3.4 && Math.abs(this.pos[1] - a[1]) < 1.2; }
  private nearBlock(): { box: Box; dir: [number, number] } | null {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), dir: [number, number] = Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
    const p: V3 = [this.pos[0] + dir[0] * (TUNE.radius + 0.45), this.pos[1] + 0.5, this.pos[2] + dir[1] * (TUNE.radius + 0.45)];
    const found = this.level.boxes.find((b) => b.kind === 'block' && contains(b.min, b.max, p));
    return found ? { box: found, dir } : null;
  }
  private reach(b: Box) {
    const d = [0, 1, 2].map((a) => Math.max(b.min[a]! - this.pos[a]!, 0, this.pos[a]! - b.max[a]!));
    return len(d[0]!, d[1]!, d[2]!);
  }
  private useNearby(): boolean {
    const lever = this.nearLever();
    if (lever) {
      this.levers.add(lever.id);
      this.yaw = Math.atan2(lever.at[0] - this.pos[0], lever.at[2] - this.pos[2]);
      this.events.push({ type: 'lever', id: lever.id, at: lever.at });
      if (this.level.opens[lever.id]) this.open(this.level.opens[lever.id]!);
      if (this.powerOff && this.level.power.levers.includes(lever.id)) { this.box(this.level.power.cage).on = false; this.opened.add(this.level.power.cage); this.events.push({ type: 'powerdown' }); }
      return true;
    }
    if (this.atAltar()) {
      for (const id of this.carried) { this.placed.push(id); this.events.push({ type: 'place', id, at: this.level.altar! }); }
      this.carried = [];
      if (this.placed.length >= 2 && this.level.altarOpens) this.open(this.level.altarOpens);
      if (this.placed.length === this.level.hearts.length) this.finish();
      return true;
    }
    const block = this.nearBlock();
    if (!block) return false;
    const { box: b, dir } = block, axis = dir[0] ? 0 : 2, other = dir[0] ? 2 : 0, s = dir[0] + dir[1];
    const at: V3 = [...this.pos];
    at[axis] = (s > 0 ? b.min[axis] : b.max[axis]) - s * (TUNE.radius + 0.05);
    at[other] = (b.min[other] + b.max[other]) / 2;
    if (!this.free(at)) return false;
    this.pos[0] = at[0]; this.pos[2] = at[2];
    this.vel[0] = this.vel[1] = this.vel[2] = 0;
    this.wall = dir;
    this.yaw = Math.atan2(dir[0], dir[1]);
    this.held = b;
    this.letGo = false;
    this.set('grip');
    return true;
  }
  private grip(input: Input, pressed: { jump: boolean; act: boolean }) {
    const b = this.held!;
    if (pressed.act || pressed.jump) this.letGo = true;
    if (this.shove) {
      const step = Math.min(DT, this.shove.time), v = 2 / TUNE.push;
      for (const a of [0, 2] as const) { const d = this.shove.dir[a] * v * step; b.min[a] += d; b.max[a] += d; this.pos[a] += d; }
      this.shove.time -= step;
      if (this.shove.time > 1e-6) return;
      for (const a of [0, 2] as const) { b.min[a] = Math.round(b.min[a]); b.max[a] = Math.round(b.max[a]); }
      this.shove = null;
      this.checkPlates();
      return;
    }
    if (this.letGo) { this.letGo = false; this.buffer = 0; this.held = null; this.set('ground'); return; }
    const toward = input.x * this.wall[0] + input.z * this.wall[1];
    if (Math.abs(toward) < 0.6) return;
    const s = Math.sign(toward), dir: V3 = [this.wall[0] * s, 0, this.wall[1] * s], eps = 0.02;
    const lo: V3 = [b.min[0] + dir[0] * 2 + eps, b.min[1] + eps, b.min[2] + dir[2] * 2 + eps], hi: V3 = [b.max[0] + dir[0] * 2 - eps, b.max[1] - eps, b.max[2] + dir[2] * 2 - eps];
    if (this.level.boxes.some((o) => o !== b && overlaps(o, lo, hi))) return;
    // Nothing is pushed over an edge.
    const middle: V3 = [(lo[0] + hi[0]) / 2, b.min[1] + 0.1, (lo[2] + hi[2]) / 2];
    if (b.min[1] - this.floorUnder(middle) > 0.1) return;
    for (const m of [1, 2]) if (!this.free([this.pos[0] + dir[0] * m, this.pos[1] + 0.02, this.pos[2] + dir[2] * m], 1, b)) return;
    this.shove = { box: b, dir, time: TUNE.push };
    this.events.push({ type: 'push' });
  }
  private checkPlates() {
    for (const plate of this.level.plates) {
      const down = this.level.boxes.some((b) => b.kind === 'block' && b.min[0] === plate.min[0] && b.min[2] === plate.min[2]);
      if (down === this.plates.has(plate.id)) continue;
      if (down) { this.plates.add(plate.id); this.events.push({ type: 'plate', id: plate.id, at: plate.min }); } else this.plates.delete(plate.id);
    }
    if (this.level.platesOpen && this.plates.size === this.level.plates.length) this.open(this.level.platesOpen);
  }
  private open(id: string) { if (!this.opened.has(id)) { this.opened.add(id); this.events.push({ type: 'gate', id }); } }

  private roar() {
    this.roaring = TUNE.roarTime;
    this.events.push({ type: 'roar' });
    for (const b of this.level.boxes) if (b.on && b.kind === 'cracked' && this.reach(b) < 7) {
      b.on = false; this.opened.add(b.id!);
      this.events.push({ type: 'crack', id: b.id!, at: [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2] });
    }
    for (const d of this.drones) if (len(d.at[0] - this.pos[0], d.at[1] - this.pos[1], d.at[2] - this.pos[2]) < TUNE.roarReach) { d.stun = TUNE.stun; d.sees = 0; this.roared = true; this.events.push({ type: 'stun' }); }
    for (const i of this.icicles) if (i.state === 'hang' && len(i.at[0] - this.pos[0], i.at[2] - this.pos[2]) < 8) { i.state = 'shake'; i.time = 0; }
  }

  // ---- The world around her ----

  private world() {
    for (const m of this.level.movers) {
      const b = this.box(m.id), u = (1 - Math.cos((this.time / m.period + (m.phase ?? 0)) * Math.PI * 2)) / 2;
      b.delta ??= [0, 0, 0];
      for (const a of [0, 1, 2] as const) {
        const size = b.max[a] - b.min[a], at = m.from[a] + (m.to[a] - m.from[a]) * u;
        b.delta[a] = at - b.min[a]; b.min[a] = at; b.max[a] = at + size;
      }
    }
    for (const id of this.opened) {
      const g = this.byId.get(id), done = this.gates.get(id) ?? 0;
      if (g?.kind !== 'gate' || done >= 1) continue;
      const next = Math.min(1, done + DT / 2.2);
      this.gates.set(id, next);
      if (next >= 0.75) g.on = false;
    }
    for (const c of this.crumbles) if (c.time >= 0) {
      c.time += DT;
      if (c.time > 1.1) c.box.on = false;
      if (c.time > 5) { const [min, max] = [c.box.min, c.box.max]; const [lo, hi] = this.bounds(); if (!overlaps({ ...c.box, on: true }, lo, hi) && min && max) { c.box.on = true; c.time = -1; } }
    }
    this.dronesFly();
    for (const i of this.icicles) {
      const [x, , z] = i.at, near = len(this.pos[0] - x, this.pos[2] - z), below = this.pos[1] < i.at[1];
      i.time += DT;
      if (i.state === 'hang' && near < 2.6 && below && this.mode !== 'dead') { i.state = 'shake'; i.time = 0; this.events.push({ type: 'icicle', id: 'shake', at: i.at }); }
      else if (i.state === 'shake' && i.time > 0.55) { i.state = 'fall'; i.time = 0; }
      else if (i.state === 'fall') {
        i.y = i.at[1] - 0.5 * 26 * i.time * i.time;
        if (near < 0.85 && i.y - 1.6 < this.pos[1] + 1 && i.y > this.pos[1]) this.die('ice');
        if (i.y - 1.6 < this.floorUnder(i.at)) { i.state = 'gone'; i.time = 0; this.events.push({ type: 'icicle', id: 'smash', at: [x, i.y - 1.4, z] }); }
      }
    }
  }
  private floorUnder(p: V3) { let y = -Infinity; for (const b of this.near(p[0], p[2])) if (b.on && p[0] > b.min[0] && p[0] < b.max[0] && p[2] > b.min[2] && p[2] < b.max[2] && b.max[1] < p[1]) y = Math.max(y, b.max[1]); return Math.max(y, this.land(p[0], p[2])); }

  private dronesFly() {
    let sees = 0;
    this.level.drones.forEach((plan, n) => {
      const d = this.drones[n]!;
      if (this.powerOff) { d.sees = 0; d.at[1] = Math.max(d.at[1] - DT * 3, this.floorUnder(d.at) + 0.3); return; }
      d.stun = Math.max(0, d.stun - DT);
      if (d.stun > 0) return;
      const goal = plan.path[(d.leg + 1) % plan.path.length]!, dx = goal[0] - d.at[0], dy = goal[1] - d.at[1], dz = goal[2] - d.at[2], far = len(dx, dy, dz), s = plan.speed * DT;
      if (d.sees === 0) { if (far <= s) d.leg = (d.leg + 1) % plan.path.length; else { d.at[0] += (dx / far) * s; d.at[1] += (dy / far) * s; d.at[2] += (dz / far) * s; } }
      const inside = this.mode !== 'dead' && this.pos[1] < d.at[1] && d.at[1] - this.pos[1] < 9 && len(this.pos[0] - d.at[0], this.pos[2] - d.at[2]) < TUNE.sight;
      if (inside && d.sees === 0) this.events.push({ type: 'spotted' });
      d.sees = inside ? d.sees + DT : 0;
      sees = Math.max(sees, d.sees);
    });
    this.alarm = clamp(sees / TUNE.caught, 0, 1);
    if (this.alarm >= 1) this.die('drone');
  }
  ventOpen(n: number) { const v = this.level.vents[n]!; return !this.powerOff && !(v.off && this.levers.has(v.off)) && (this.time + v.phase) % v.period < v.open; }

  /** Things that happen by being there. */
  private touch() {
    const p = this.pos, chest: V3 = [p[0], p[1] + 0.6, p[2]];
    const near = (at: V3, r: number) => len(at[0] - p[0], at[1] + 0.3 - chest[1], at[2] - p[2]) < r;
    for (const h of this.level.hearts) if (!this.carried.includes(h.id) && !this.placed.includes(h.id) && near(h.at, 1.5) && (!h.caged || this.powerOff)) {
      this.carried.push(h.id); this.events.push({ type: 'heart', id: h.id, at: h.at });
    }
    this.level.fish.forEach((at, n) => { if (!this.fish.has(n) && near(at, 1.6)) { this.fish.add(n); this.events.push({ type: 'fish', id: String(n), at }); } });
    for (const s of this.level.stones) if (!this.stones.has(s.id) && near(s.at, 2)) { this.stones.add(s.id); this.events.push({ type: 'stone', id: s.id }); }
    this.level.vents.forEach((v, n) => {
      // The first wisps are a last warning.
      if (this.ventOpen(n) && (this.time + v.phase) % v.period > 0.2 && Math.abs(p[0] - v.at[0]) < v.size[0] / 2 && Math.abs(p[2] - v.at[2]) < v.size[2] / 2 && p[1] < v.at[1] + v.size[1] && p[1] > v.at[1] - 0.5) this.die('steam');
    });
    const cub = this.level.cub;
    if (cub && !this.cub && this.powerOff && near(cub.at, 2.2)) { this.cub = true; this.events.push({ type: 'cub' }); }
    if (cub && this.cub && this.mode === 'ground' && contains(cub.exit.min, cub.exit.max, p)) { this.finish(); return; }
    if (this.mode === 'ground') for (const c of this.level.checkpoints) if (c.id !== this.checkpoint && contains(c.min, c.max, p)) { this.checkpoint = c.id; this.events.push({ type: 'checkpoint', id: c.id }); }
    const zone = this.level.zones.find((z) => contains(z.min, z.max, p));
    if (zone && zone.name !== this.zone) { this.zone = zone.name; this.events.push({ type: 'zone', id: zone.name }); }
  }

  private die(cause: 'air' | 'steam' | 'drone' | 'ice' | 'fall') {
    if (this.mode === 'dead' || this.mode === 'end') return;
    this.set('dead'); this.shove = null; this.held = null;
    this.events.push({ type: 'death', cause });
  }
  /** Back to the last checkpoint; nothing found or solved is lost. */
  respawn() {
    const c = this.level.checkpoints.find((k) => k.id === this.checkpoint)!;
    c.spawn.forEach((v, a) => { this.pos[a] = v + (a === 1 ? 0.01 : 0); this.vel[a] = 0; });
    this.yaw = c.yaw; this.air = TUNE.air; this.alarm = 0; this.under = false; this.held = null; this.shove = null; this.roaring = 0; this.floor = null; this.trail.length = 0;
    for (const i of this.icicles) { i.state = 'hang'; i.y = i.at[1]; }
    for (const k of this.crumbles) { k.box.on = true; k.time = -1; }
    for (const d of this.drones) d.sees = 0;
    this.mode = 'ground'; this.modeTime = 0;
  }

  // ---- Saving ----

  save(): Save {
    const blocks: Save['blocks'] = {};
    for (const b of this.level.boxes) if (b.kind === 'block') blocks[b.id!] = [Math.round(b.min[0]), b.min[1], Math.round(b.min[2])];
    return { level: this.level.id, cub: this.cub, checkpoint: this.checkpoint, hearts: [...this.carried], placed: [...this.placed], levers: [...this.levers], stones: [...this.stones], fish: [...this.fish], opened: [...this.opened], blocks, time: this.time };
  }
  private restore(s: Save) {
    this.checkpoint = this.level.checkpoints.some((c) => c.id === s.checkpoint) ? s.checkpoint : this.level.checkpoints[0]!.id;
    this.cub = s.cub ?? false;
    this.carried = [...s.hearts]; this.placed = [...s.placed];
    this.levers = new Set(s.levers); this.stones = new Set(s.stones); this.fish = new Set(s.fish); this.opened = new Set(s.opened);
    this.time = s.time;
    for (const id of this.opened) { const b = this.byId.get(id); if (b) { b.on = false; if (b.kind === 'gate') this.gates.set(id, 1); } }
    for (const [id, min] of Object.entries(s.blocks)) {
      const b = this.byId.get(id);
      if (b) for (const a of [0, 1, 2] as const) { b.max[a] += min[a] - b.min[a]; b.min[a] = min[a]; }
    }
    this.checkPlates();
    this.events = [];
    this.respawn();
  }

  /** What to do next, in a few words. */
  objective() { return this.ended ? '' : this.level.objective(this); }
}
