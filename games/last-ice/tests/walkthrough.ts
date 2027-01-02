import { DT, Game, REST, type Event, type Input } from '../src/sim/game';

/** A player made of waypoints. It only presses the buttons a person has. */
export class Player {
  readonly log: Event[] = [];
  readonly inputs: Input[] = [];
  constructor(readonly game: Game) {}

  tick(input: Partial<Input> = {}) {
    const full = { ...REST, ...input };
    this.inputs.push(full);
    this.game.step(full);
    this.log.push(...this.game.events.splice(0));
  }
  wait(seconds: number, input: Partial<Input> = {}) { for (let t = 0; t < seconds; t += DT) this.tick(input); }
  until(done: () => boolean, input: () => Partial<Input>, what: string, limit = 25) {
    for (let t = 0; !done(); t += DT) {
      if (t > limit) throw new Error(`${what}: stuck at ${this.where()}`);
      if (this.game.mode === 'dead') throw new Error(`${what}: died at ${this.where()} (${JSON.stringify(this.log.at(-1))})`);
      this.tick(input());
    }
  }
  where() { const g = this.game; return `${g.pos.map((v) => v.toFixed(2)).join(', ')} ${g.mode}`; }
  towards(x: number, z: number): { x: number; z: number; d: number } {
    const dx = x - this.game.pos[0], dz = z - this.game.pos[2], d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d, d };
  }
  /** Walks (or swims) to a place. */
  go(x: number, z: number, near = 0.35, extra: Partial<Input> = {}) {
    this.until(() => this.towards(x, z).d < near, () => { const t = this.towards(x, z), k = Math.min(1, t.d / 0.8 + 0.25); return { x: t.x * k, z: t.z * k, ...extra }; }, `go ${x},${z}`);
  }
  /** Runs at a place, jumps now, and holds on until she stands, climbing if she catches an edge. */
  leap(x: number, z: number, height: number) {
    const aim = () => { const t = this.towards(x, z); return t.d < 0.2 ? { x: 0, z: 0 } : { x: t.x, z: t.z }; };
    this.tick({ ...aim(), jump: true });
    this.until(() => this.game.mode === 'ground' && this.game.pos[1] > height - 0.1, () => ({ ...aim(), jump: this.game.mode === 'air' && this.game.vel[1] > 0 }), `leap to ${x},${z}`, 6);
  }
  press(key: 'act' | 'roar' | 'jump') { this.tick(); this.tick({ [key]: true }); this.tick(); }
  /** Moves the block she faces by some cells; negative pulls. */
  shove(cells: number) {
    const g = this.game;
    this.press('act');
    if (g.mode !== 'grip') throw new Error(`no grip at ${this.where()}`);
    const [dx, dz] = g.wall, s = Math.sign(cells);
    for (let n = 0; n < Math.abs(cells); n++) {
      this.until(() => g.shove !== null, () => ({ x: dx * s, z: dz * s }), 'shove', 1);
      this.until(() => g.shove === null, () => ({}), 'shoving', 3);
    }
    this.press('act');
  }
  face(x: number, z: number) { this.wait(0.5, { x: x * 0.6, z: z * 0.6 }); }
}

export function shore(p: Player) {
  p.go(0, -54.6); p.leap(0, -47, 0.5);
  p.go(0, -44.6);
  const floe = p.game.box('floe-2');
  p.until(() => Math.abs((floe.min[0] + floe.max[0]) / 2) < 1.2, () => ({}), 'floe');
  p.leap(0, -37.5, 0.5);
  p.until(() => p.towards((floe.min[0] + floe.max[0]) / 2, -35).d < 0.4, () => p.towards((floe.min[0] + floe.max[0]) / 2, -35), 'cross floe');
  p.leap(p.game.pos[0], -20.6, -0.4);
  p.go(-5, -21.5); p.leap(-5, -18, 3.6);
  p.go(-2.6, -18); p.leap(2, -18, 6.2);
  p.go(6.5, -17.5); p.go(6.5, -14.5); p.press('roar'); p.wait(0.6);
  p.go(6.5, -4); p.go(6.5, 0);
}
export function weights(p: Player) {
  p.go(-6, 6); p.go(-18, 6);
  // Block A to the high ledge: west by three, north by four.
  p.go(-22.8, 3); p.face(-1, 0); p.shove(3);
  p.go(-29, 1.2); p.go(-31, 1.2); p.face(0, 1); p.shove(4);
  p.leap(-31, 11, 4); p.leap(-34, 11, 7);
  p.go(-34, 14.8); p.press('act');
  p.go(-31, 16);
  // Block A onto the first plate: it stands at -31, 11.
  p.go(-31, 13.5); p.face(0, -1); p.shove(-1);
  p.go(-28.6, 15.4); p.go(-28.6, 13); p.face(-1, 0); p.shove(-5);
  // Block B out of its cage and onto the second.
  p.go(-29, 1); p.go(-29, -1); p.face(0, -1); p.shove(-4);
  p.go(-26, 9); p.go(-25, 16); p.go(-25, 21);
  p.go(-25, 16); p.go(-26, 10); p.go(-24, 6); p.go(-10, 6); p.go(-3.8, 8); p.go(-2, 8); p.press('act');
}
export function water(p: Player) {
  const g = p.game;
  p.go(6, 6); p.go(17.5, 6); p.go(21.5, 6);
  const dive = (x: number, floor: number) => p.until(() => p.towards(x, 6).d < 0.4, () => { const t = p.towards(x, 6); return { x: t.x, z: t.z, act: g.pos[1] > floor }; }, `dive ${x}`);
  p.until(() => g.pos[1] < -5, () => ({ act: true }), 'down');
  dive(32.5, -5);
  p.until(() => g.air > 25.9, () => ({ jump: g.under }), 'breathe');
  p.until(() => g.pos[1] < -5, () => ({ act: true }), 'down again');
  dive(43, -5);
  p.until(() => !g.under, () => ({ jump: g.under }), 'up');
  p.until(() => g.mode === 'ground', () => ({ x: 1 }), 'out of the pool');
  p.go(53, 4.4); p.leap(53, 0.5, 4.8); p.go(54.4, 0); p.go(53, 1.2);
  p.leap(53, 6, 5.9); p.go(53, 7.4); p.leap(53, 12, 7); p.go(51.6, 13);
  p.leap(48, 17.5, 9.2); p.go(45.8, 16.7); p.leap(42, 15, 10);
  p.go(41, 14); p.press('roar'); p.wait(0.6);
  p.go(36, 14, 0.5); p.go(34.8, 14); p.wait(1.6); p.go(25, 14); p.wait(1.6); p.go(15, 14); p.go(12, 13);
  p.until(() => g.mode === 'ground', () => ({}), 'drop into the hall');
  p.go(3, 8.5); p.press('act');
}
export function station(p: Player) {
  const g = p.game;
  p.wait(2.4); p.go(0, 12); p.go(0, 24.6); p.wait(1.6); p.go(0, 28.2); p.wait(1.6); p.go(0, 31.4); p.wait(1.6); p.go(0, 37);
  const vent = (n: number) => p.until(() => { const v = g.level.vents[n]!, t = (g.time + v.phase) % v.period; return t > v.open && t < v.period - 1; }, () => ({}), 'vent');
  // The gantry.
  p.go(9, 37.5); p.go(13, 39.6); p.leap(13, 42, 4.6); p.go(15, 43.3); p.leap(15, 47.3, 7.4);
  for (const [n, z] of [[0, 56], [1, 62], [2, 67.5]] as const) { vent(n); p.go(16, z); }
  p.go(16, 69); p.press('act');
  // North platform: roar at the drone, then close the valve.
  p.go(12.2, 69); p.until(() => g.mode === 'ground', () => ({}), 'down'); p.go(10.5, 73);
  p.go(6, 73.2); p.press('roar'); p.wait(1); p.leap(6, 76.4, 5); p.go(0, 78.4); p.press('act');
  p.go(-8, 76); p.go(-10.5, 74);
  // West valve.
  p.go(-14, 71); p.press('roar'); p.wait(1); p.go(-18, 67.4); p.press('act'); p.wait(0.5);
  p.go(-9.3, 63); p.go(-9.3, 51); p.go(0, 49.6); p.go(0, 51.4); p.go(0, 49); p.go(0, 37); p.go(0, 20); p.go(0, 11); p.press('act');
}


// ---- Level 2 ----

export function ice(p: Player) {
  const g = p.game;
  p.go(-2, -37.6); p.leap(-2, -34.6, -0.1); p.leap(1, -30.4, -0.1); p.leap(-1.5, -26.5, -0.1); p.leap(-1.5, -22.5, -0.1);
  // Around the light, or stun it.
  p.go(4, -20.6); p.until(() => Math.hypot(g.drones[0]!.at[0] - 8, g.drones[0]!.at[2] + 14) < 7, () => ({}), 'drone'); p.press('roar'); p.wait(0.6);
  p.go(16, -8); p.go(12, 1.2); p.leap(12, 5.5, 3); p.go(11.5, 7.6); p.leap(11.5, 11.5, 6);
  p.go(10.2, 12); p.leap(7.5, 12, 9);
}
export function hold(p: Player) {
  const g = p.game;
  p.go(4.6, 13); p.go(4.6, 24); p.go(3, 24);
  p.until(() => g.mode === 'ground' && g.pos[1] < 2, () => ({}), 'into the hold');
  p.go(-2, 24.5); p.go(-5, 26.8); p.face(0, 1); p.shove(4);
  p.go(-2.6, 33.5); p.go(-2.6, 37); p.face(-1, 0); p.shove(-2);
  p.wait(2.4); p.go(2.4, 35); p.go(2, 38.8); p.go(0, 39.2); p.go(0, 45.5);
}
export function engine(p: Player) {
  const g = p.game;
  const clear = (n: number, z: number, x: number) => { p.until(() => { const v = g.level.vents[n]!, t = (g.time + v.phase) % v.period; return t > v.open && t < v.period - 0.9; }, () => ({}), 'vent'); p.go(x, z); };
  clear(0, 49.4, 0); clear(1, 52, 0); p.go(-4.5, 56.7);
  p.until(() => g.box('piston-1').max[1] < 1.6, () => ({}), 'piston down'); p.leap(-4.5, 59, 1.3);
  p.until(() => g.box('piston-1').max[1] > 4.1, () => ({}), 'piston up'); p.leap(-4.5, 63.5, 5.6);
  p.go(-5.6, 65); p.press('act');
  p.go(4.6, 64.8); p.leap(5, 67.2, 8.6); p.go(5, 67.2); p.leap(2.8, 67.2, 11.6); p.leap(5.2, 67.2, 14.3); p.go(5.2, 65.7); p.leap(5.2, 62.5, 17);
}
export function bridge(p: Player) {
  const g = p.game;
  p.go(-3, 60.6); p.press('act');
  p.go(0, 57);
  p.until(() => { const v = g.level.vents[2]!, t = (g.time + v.phase) % v.period; return t > v.open && t < v.period - 0.9; }, () => ({}), 'sparks');
  p.go(0, 52); p.go(0, 43.2);
}
export function crane(p: Player) {
  const g = p.game, middle = (id: string) => (g.box(id).min[2] + g.box(id).max[2]) / 2;
  const ride = (id: string, done: () => boolean) => p.until(done, () => { const t = p.towards(0, middle(id) - 1.2); return t.d < 0.25 ? {} : { x: t.x * 0.6, z: t.z * 0.6 }; }, id);
  p.until(() => middle('load-1') > 38, () => ({}), 'load 1'); p.leap(0, 38.6, 16.2);
  ride('load-1', () => middle('load-1') < 28.6 && middle('load-2') > 22.2); p.leap(0, 22.8, 15.4);
  ride('load-2', () => middle('load-2') < 13.4); p.leap(0, 7, 14.8);
  p.go(0, 6); p.press('act');
}
export function home(p: Player) {
  const g = p.game;
  p.go(4, 5); p.until(() => g.mode === 'ground', () => ({}), 'down to the deck');
  p.go(4.6, 14); p.go(4.6, 33); p.go(1.5, 34.5); p.go(4.6, 33); p.go(4.6, 14); p.go(3.6, 6);
  p.until(() => g.ended, () => ({ z: -1 }), 'off the bow');
}

// ---- Level 3 ----

export function drift(p: Player) {
  const g = p.game, floe = g.box('floe-2');
  p.go(-29.6, -65); p.leap(-24, -64, 0.5); p.go(-22, -63.5); p.go(-19.6, -61.5);
  p.until(() => floe.min[0] < -15.5, () => ({}), 'floe'); p.leap(-13.5, -59.8, 0.5);
  p.until(() => floe.min[0] > -14, () => ({}), 'floe across'); p.go(floe.max[0] - 0.6, -58); p.leap(-5, -55, 0.5);
  p.go(-2, -50.2); p.leap(1, -44, 0.5); p.go(1.5, -37.4); p.leap(1.5, -32, 1.8);
}
/** The edge of a light, or the roar that puts it out for a while. */
const dodge = (p: Player, n: number) => { const g = p.game, d = g.drones[n]!; p.until(() => Math.hypot(d.at[0] - g.pos[0], d.at[1] - g.pos[1], d.at[2] - g.pos[2]) < 11, () => ({}), 'drone'); p.press('roar'); p.wait(0.6); };
export function boathouse(p: Player) {
  p.go(1.5, -32.4); dodge(p, 0); p.go(4, -29); p.go(15, -28); p.go(18, -26); p.go(18.8, -22.3); p.go(22, -22.25); p.go(26.6, -22.6); p.press('act'); p.go(22, -22.25); p.go(18.8, -22.3);
}
export function yard(p: Player) {
  for (const [x, z] of [[20, -15.5], [20, -7.5], [20, 0.5], [20, 5.6]] as const) p.go(x, z);
  dodge(p, 1); for (const [x, z] of [[20.4, 8.6], [22.5, 12.5], [22, 16], [19.6, 22.5], [14.4, 22.5]] as const) p.go(x, z);
}
export function quay(p: Player) {
  p.go(13, 16); p.go(7, 14); dodge(p, 2); p.go(-10, 18.5); p.go(-21, 18); p.go(-23, 18); p.face(-1, 0); p.shove(4);
  p.go(-28.5, 20); p.go(-33, 20.3); p.leap(-33, 18, 4.85); p.go(-33, 17.8); p.leap(-33, 15, 8); p.go(-33.3, 12.6); p.press('act');
  p.go(-31, 16); p.go(-27.6, 20); p.until(() => p.game.mode === 'ground', () => ({}), 'down');
}
export function research(p: Player) {
  const g = p.game; p.go(-26, 25); p.leap(-26, 31, 2.7); p.go(-33, 35.5); p.until(() => g.blowing() === 0 && g.time % 8 < 3.5, () => ({}), 'wind'); p.leap(-33.5, 39.5, 5.5); p.go(-35.6, 39.8);
  p.leap(-41, 39.8, 5.7); p.until(() => g.blowing() === 0, () => ({}), 'wind'); p.go(-42.8, 39.2); p.press('act');
}
export function rescue(p: Player) {
  p.go(-37.6, 37); p.go(-27, 31.5); p.leap(-26, 29.6, 3.6); p.go(-26, 29.5, 0.2); p.leap(-26, 24, 2.8);
  for (const [x, z] of [[-10, 18.5], [-1, 18.5], [-1, 12.5], [7, 13], [12.5, 20], [14.4, 22.5]] as const) p.go(x, z);
  p.leap(17, 22.5, 4.3); p.leap(19.4, 22.5, 5.8);
  for (const [x, z] of [[23, 23.5], [26, 24.6], [33, 24.4], [39, 23.4], [47, 22.5], [52.5, 20], [52.5, 12], [52.5, 4], [52.5, -4], [49.5, -8], [49.5, -20], [52.5, -28], [56, -32.5], [56, -40.5], [56, -48.5], [56, -56.5], [56, -64], [56, -84], [56, -99]] as const) p.go(x, z);
  p.until(() => p.game.ended, () => ({ z: -1 }), 'over the bridge');
}
export const LEVEL_1 = [shore, weights, water, station];
export const LEVEL_2 = [ice, hold, engine, bridge, crane, home];
export const LEVEL_3 = [drift, boathouse, yard, quay, research, rescue];
