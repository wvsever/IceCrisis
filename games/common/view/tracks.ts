import { Group, MathUtils, Vector3, type Object3D } from 'three';
import { groundAt } from '../../../arctic-engine/creatures/ground.ts';
import { Breath } from '../../../arctic-engine/effects/breath.ts';
import { Prints, PRINTS_NEAR } from '../../../arctic-engine/ice/prints.ts';
import { centre, depth, floeOf, TOP, type Field, type Floe } from '../../../arctic-engine/sim/floes.ts';
import type { Walker } from '../../../arctic-engine/sim/walker.ts';
import type { BearView } from '../../../arctic-engine/creatures/bear.ts';
import { weather } from '../../../arctic-engine/creatures/coat.ts';
import type { Body, LiveWater } from '../../../arctic-engine/water/live-water.ts';
import { swimmer } from './live.ts';
import { SWIMMERS, swimming } from './water.ts';
import type { IceView } from '../../../arctic-engine/ice/floes.ts';

const { clamp } = MathUtils;
interface Follower { paws: { bone: Object3D; rest: number; down: boolean; front: boolean }[]; ribs: Object3D; jaw: Object3D; breath: number; puffs: number; tired: number; height: number; /** What the water knows of it. */ body: Body }
/** Closer than this it is seen whether a paw stands on the snow or in it. */
const CLOSE = 12;
const NEAR = PRINTS_NEAR, at = new Vector3();
/**
 * What bears do to the snow and the air around them: footprints that stay with their ice, shade under the paws and the body,
 * and breath. It also finds out how high the drawn snow lies, so nobody hovers over it. For the eye only.
 */
export class Tracks {
  readonly root = new Group(); private readonly followers = new WeakMap<BearView, Follower>(); private readonly prints: Prints; private readonly breath = new Breath();
  private eye = new Vector3(); private now = 0;
  private readonly contact: boolean; private readonly live: LiveWater | null;
  /** `contact`: whether a last pass darkens what lies close together. */
  constructor(sun: Vector3, live: LiveWater | null, contact = false) { this.live = live; this.contact = contact; this.prints = new Prints(sun); this.root.add(this.prints.mesh, this.breath.mesh); }
  /** How far the drawn snow lies above the height of the rules, which is flat. */
  private rise(ice: IceView, x: number, z: number): number | null {
    const y = groundAt(ice.root, x, z); return y !== null && Math.abs(y - TOP) < 0.25 ? y - TOP : null;
  }
  private know(v: BearView): Follower {
    let f = this.followers.get(v); if (f) return f; const bone = (n: string) => v.root.getObjectByName(n)!, paws = ['fingersL', 'fingersR', 'toesL', 'toesR'].map((n, k) => ({ bone: bone(n), rest: 0, down: true, front: k < 2 }));
    v.root.updateMatrixWorld(true); const base = v.root.matrixWorld.elements[13]!; for (const p of paws) p.rest = p.bone.getWorldPosition(at).y - base;
    f = { paws, ribs: bone('belly'), jaw: bone('jaw'), breath: Math.abs(base * 7.7 + v.root.position.x) % 3, puffs: 0, tired: 0, height: 0, body: swimmer() }; this.followers.set(v, f); return f;
  }
  /** Call for every bear that is shown, after its `update`. */
  /** Swimmers since the last picture, for their waves in the water. */ private swims = 0;
  follow(v: BearView, w: Walker, size: number, ice: IceView, field: Field, tick: number, seconds: number) {
    const f = this.know(v), { position: p } = v.root, floe = w.on ? floeOf(field, w.on) : null, speed = Math.hypot(w.vx, w.vz), far = Math.hypot(p.x - this.eye.x, p.z - this.eye.z); v.higher = null; if (far > NEAR) return;
    if ((w.mode === 'swim' || w.mode === 'out') && this.swims < SWIMMERS.length) {
      SWIMMERS[this.swims++]!.set(p.x, p.z, v.root.rotation.y, 0.3 + Math.min(0.7, speed / 2.7) * 0.7);
      const b = f.body, yaw = v.root.rotation.y; if (Math.hypot(p.x - b.oldX, p.z - b.oldZ) > 3) { b.oldX = p.x; b.oldZ = p.z; } b.x = p.x; b.z = p.z; b.fx = Math.sin(yaw); b.fz = Math.cos(yaw); b.much = Math.min(1, speed / 2.7); this.live?.press(b);
    }
    const stands = w.mode === 'ground' && floe; f.height = stands ? this.rise(ice, p.x, p.z) ?? f.height : 0; v.ground = MathUtils.damp(v.ground, f.height, 12, seconds); if (stands && far < CLOSE) v.higher = (x, z) => (this.rise(ice, x, z) ?? v.ground) - v.ground;
    if (floe && (stands || w.mode === 'air' || w.mode === 'climb')) this.touch(v, f, w, size, ice, field, floe, tick);
    else if (w.mode === 'air') { const under = this.rise(ice, p.x, p.z); if (under !== null) this.prints.shade(p.x, TOP + under + 0.02, p.z, v.root.rotation.y, 0.5 * size, 0.75 * size, 0.3 * clamp(1.2 - (p.y - TOP) / 1.4, 0.2, 1), 0, 1, 9); for (const paw of f.paws) paw.down = false; }
    // Breath: slow at rest, fast after a run.
    f.tired = clamp(f.tired + seconds * (speed > 3 ? 0.12 : -0.06), 0, 1); f.breath += seconds / MathUtils.lerp(3.4, 1.5, f.tired);
    if (f.breath > 1) { f.breath -= Math.floor(f.breath); f.puffs = 5; }
    if (f.puffs > 0 && f.breath > (5 - f.puffs) * 0.055) {
      f.puffs--; f.jaw.getWorldPosition(at); const yaw = v.root.rotation.y, x = Math.sin(yaw), z = Math.cos(yaw), s = size / 1.6;
      this.breath.puff(at.x + x * 0.27 * s, at.y - 0.02 * s, at.z + z * 0.27 * s, x * 0.75 + w.vx * 0.55, -0.1, z * 0.75 + w.vz * 0.55, 0.75 * s);
    }
  }
  private touch(v: BearView, f: Follower, w: Walker, size: number, ice: IceView, field: Field, floe: Floe, tick: number) {
    const c = centre(field, floe, tick), base = v.root.position.y, yaw = v.root.rotation.y, near = (x: number, z: number) => depth(floe, x - c.x, z - c.z);
    // The last pass darkens what lies close under something by itself. Its reach ends at the edge of the screen and with the smallest gaps, so some of this stays.
    const own = this.contact ? 0.1 : 1; v.root.updateMatrixWorld(true);
    if (w.mode === 'ground') { f.ribs.getWorldPosition(at); const e = near(at.x, at.z); this.prints.shade(at.x, base + 0.02, at.z, yaw, 0.3 * size, 0.55 * size, 0.72 * own, e.nx, e.nz, e.d); }
    for (const paw of f.paws) {
      paw.bone.getWorldPosition(at); const up = (at.y - base - paw.rest - v.mover.raised(paw.bone)) / size, x = at.x + Math.sin(yaw) * 0.02 * size, z = at.z + Math.cos(yaw) * 0.02 * size, e = near(x, z); if (e.d < 0.02) continue;
      if (up < 0.13) this.prints.shade(x, base + 0.02, z, yaw, 0.14 * size, 0.16 * size, 0.9 * own * (1 - up / 0.13) ** 2, e.nx, e.nz, e.d);
      if (up > 0.045) paw.down = false;
      else if (!paw.down && up < 0.02 && w.mode === 'ground') {
        paw.down = true; if (e.d < 0.1) continue; const k = floe.scale, y = (this.rise(ice, x, z) ?? v.ground) + TOP;
        this.prints.add({ floe: floe.id, x: (x - c.x) / k, y, z: (z - c.z) / k, yaw: yaw + (Math.sin(this.prints.count * 12.9 + x) * 0.1), wide: (paw.front ? 0.105 : 0.098) * size, long: (paw.front ? 0.112 : 0.128) * size, born: this.now, deep: 0.9 + 0.1 * Math.sin(x * 9), nx: e.nx, nz: e.nz, d: e.d / k });
      }
    }
  }
  /** Call once for each picture, after the ice and all bears. */
  update(field: Field, ice: IceView, tick: number, now: number, eye: Vector3) {
    swimming.value = this.swims; for (let k = this.swims; k < SWIMMERS.length; k++) SWIMMERS[k]!.w = 0; this.swims = 0;
    this.now = now; this.eye.copy(eye); this.breath.update(now);
    this.prints.update(new Map(field.floes.map((f) => { const { x, z } = centre(field, f, tick); return [f.id, { x, z, scale: f.scale, lift: ice.bob(field, f, tick, now) - (f.crack ? Math.max(0.12, Math.min(1, (tick - f.crack) / (f.due - f.crack))) * 0.07 : 0) }]; })), now, eye, weather.storm);
  }
  /** Another match has other ice. */
  clear() { this.prints.clear(); this.breath.clear(); }
  dispose() { this.prints.dispose(); this.breath.dispose(); this.root.removeFromParent(); }
}
