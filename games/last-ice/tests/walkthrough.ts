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
export function everything(p: Player) { shore(p); weights(p); water(p); station(p); }
