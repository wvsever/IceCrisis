/** Small things that make the yard alive and count for nothing: cones that fly when they are hit, strings of lamps, sparks, a flag, ravens, breath and smoke. */
import { BoxGeometry, BufferAttribute, type BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { abs, attribute, cameraPosition, cos, float, instanceIndex, length, mix, normalLocal, positionLocal, sin, smoothstep, step, uniform, uv, varying, vec3 } from 'three/tsl';
import type { Powder } from '../../../../arctic-engine/effects/powder.ts';
import { speedOf, type Car } from '../../../../arctic-engine/sim/car.ts';
import { CHARGERS, level, LEVEL, WIND, type Yard } from '../sim/yard.ts';
import { LAMP_HIGH, LAMPS } from './scenery.ts';

const at = new Vector3(), one = new Vector3(1, 1, 1), turn = new Quaternion(), by = new Quaternion(), axis = new Vector3(), matrix = new Matrix4(), UP = new Vector3(0, 1, 0);
const coloured = (g: BufferGeometry, hex: number) => { const c = new Color(hex), n = g.getAttribute('position').count; g.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat()), 3)); return g; };

interface Thing { x: number; y: number; z: number; vx: number; vy: number; vz: number; q: Quaternion; sx: number; sy: number; sz: number; flies: boolean; readonly home: readonly [number, number, number] }
/** Cones beside the chargers and the drive. The truck throws them about; its own way does not change. */
class Cones {
  readonly mesh: InstancedMesh; private readonly all: Thing[]; private readonly yard: Yard;
  constructor(yard: Yard) {
    this.yard = yard; const part = (top: number, low: number, r0: number, r1: number, hex: number) => coloured(new CylinderGeometry(r1, r0, top - low, 20).translate(0, (top + low) / 2, 0), hex);
    const g = mergeGeometries([coloured(new BoxGeometry(0.38, 0.035, 0.38).translate(0, 0.018, 0), 0x1a1c1e), part(0.24, 0.035, 0.135, 0.095, 0xf04a0c), part(0.38, 0.24, 0.095, 0.062, 0xf2f4f4), part(0.58, 0.38, 0.062, 0.022, 0xf04a0c), coloured(new ConeGeometry(0.06, 0.03, 12).translate(0, 0.59, 0), 0xf5f8fa)])!;
    const places: [number, number][] = CHARGERS.flatMap(([x, z, yaw]) => { const a = (yaw * Math.PI) / 180, s = Math.abs(Math.cos(a)) > 0.5; return [[x + (s ? 1.5 : 0), z + (s ? 0.25 : 1.5)], [x - (s ? 1.5 : 0), z - (s ? 0.25 : 1.5)]] as [number, number][]; }); places.push([14.4, 17.6], [22.2, 17.4], [-24, -12], [-26, -14.5], [26, 9.5], [27.6, 7]);
    this.all = places.map(([x, z], n) => ({ x, y: 0, z, vx: 0, vy: 0, vz: 0, q: new Quaternion(), sx: 0, sy: 0, sz: 0, flies: false, home: [x, z, n * 1.7] })); this.mesh = new InstancedMesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), places.length); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(DynamicDrawUsage); this.clear();
  }
  clear() { for (const o of this.all) { const [x, z, yaw] = o.home; Object.assign(o, { x, z, y: this.yard.floor.height(x, z), vx: 0, vy: 0, vz: 0, flies: false }); o.q.setFromAxisAngle(UP, yaw); } this.write(); }
  private write() { this.all.forEach((o, n) => { this.mesh.setMatrixAt(n, matrix.compose(at.set(o.x, o.y, o.z), o.q, one)); }); this.mesh.instanceMatrix.needsUpdate = true; }
  /** Says how hard one was hit, for the sound. */
  update(car: Car, seconds: number): number {
    let moved = false, hard = 0; const s = Math.sin(car.yaw), c = Math.cos(car.yaw), h = Math.min(seconds, 0.05); if (!h) return 0;
    for (const o of this.all) {
      const dx = o.x - car.x, dz = o.z - car.z, ahead = dx * s + dz * c, side = dx * c - dz * s;
      if (Math.abs(ahead) < 2.95 && Math.abs(side) < 1.2 && o.y < car.y + 0.9) {
        // Out of the truck on the side that is nearest, as fast as the truck goes there and a little more.
        const fast = speedOf(car), flat = 1.2 - Math.abs(side) < 2.95 - Math.abs(ahead), sign = Math.sign(flat ? side : ahead) || 1, ox = (flat ? c : s) * sign, oz = (flat ? -s : c) * sign, spin = car.wy ?? 0, vx = car.vx + spin * dz, vz = car.vz - spin * dx, into = Math.max(0, vx * ox + vz * oz);
        if (into + fast * 0.25 > 0.4) { const gives = (flat ? 1.2 - Math.abs(side) : 2.95 - Math.abs(ahead)) + 0.02; o.x += ox * gives; o.z += oz * gives; o.vx = vx * 0.75 + ox * (into * 0.5 + 0.8); o.vz = vz * 0.75 + oz * (into * 0.5 + 0.8); o.vy = Math.max(o.vy, 0.8 + Math.hypot(vx, vz) * 0.28); o.sx = oz * (3 + into * 1.4); o.sz = -ox * (3 + into * 1.4); o.sy = ((o.home[2] * 7) % 6) - 3; o.flies = true; hard = Math.max(hard, Math.hypot(vx, vz)); }
      }
      if (!o.flies) continue; moved = true; const floor = this.yard.floor.height(o.x, o.z); o.vy -= 9.8 * h; o.x += o.vx * h; o.y += o.vy * h; o.z += o.vz * h;
      axis.set(o.sx, o.sy, o.sz); const w = axis.length(); if (w > 0.01) o.q.premultiply(by.setFromAxisAngle(axis.divideScalar(w), w * h)).normalize();
      // On its side it lies as high as it is thick.
      const up = axis.set(0, 1, 0).applyQuaternion(o.q).y, least = floor + 0.12 * (1 - Math.abs(up));
      if (o.y < least) {
        o.y = least; const bounce = o.vy < -1.2; o.vy = bounce ? -o.vy * 0.35 : 0; const k = Math.exp(-h * (bounce ? 14 : 3.2)); o.vx *= k; o.vz *= k; o.sx *= k; o.sy *= k; o.sz *= k;
        // It comes to lie on its side, never on its point.
        if (!bounce && Math.abs(up) < 0.95) { const lie = axis.set(0, 1, 0).applyQuaternion(o.q).setY(0).normalize(); by.setFromUnitVectors(at.set(0, 1, 0).applyQuaternion(o.q), lie); o.q.premultiply(turn.identity().slerp(by, 1 - Math.exp(-h * 9))).normalize(); }
        if (Math.hypot(o.vx, o.vz) < 0.06 && Math.hypot(o.sx, o.sz) < 0.2 && !bounce && (Math.abs(up) < 0.06 || Math.abs(up) > 0.95)) o.flies = false;
      }
    }
    if (moved) this.write(); return hard;
  }
}
/** Sparks of a charger that has been torn off: bright streaks that fall and bounce. */
class Sparks {
  readonly mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x000000, emissive: 0xffa040, emissiveIntensity: 16 }), 160); private readonly all: { p: Vector3; v: Vector3; life: number }[] = []; private readonly stubs: { at: Vector3; for: number; next: number }[] = []; private next = 0;
  constructor() { this.mesh.frustumCulled = false; this.mesh.count = 0; }
  clear() { this.all.length = this.stubs.length = 0; this.mesh.count = 0; }
  burst(p: Vector3, count: number, vx: number, vz: number, wild: number) { for (let n = 0; n < count; n++) { const o = { p: p.clone(), v: new Vector3(vx + (Math.random() - 0.5) * wild, Math.random() * wild * 0.8 + 0.6, vz + (Math.random() - 0.5) * wild), life: 0.35 + Math.random() * 0.75 }; if (this.all.length < 160) this.all.push(o); else this.all[this.next++ % 160] = o; } }
  /** A charger fell here: it goes on sparking for a while. */ torn(p: Vector3, vx: number, vz: number) { this.burst(p, 70, vx * 0.5, vz * 0.5, 8); this.stubs.push({ at: p.clone(), for: 14, next: 0.5 }); }
  update(seconds: number) {
    if (!seconds) return; for (const s of this.stubs) { s.for -= seconds; if (s.for > 0 && (s.next -= seconds) < 0) { s.next = 0.15 + Math.random() ** 2 * 2.2; this.burst(s.at, 5 + Math.floor(Math.random() * 12), 0, 0, 4); } }
    let n = 0; for (let i = this.all.length - 1; i >= 0; i--) { const o = this.all[i]!; o.life -= seconds; if (o.life <= 0) { this.all.splice(i, 1); continue; } o.v.y -= 9.8 * seconds; o.p.addScaledVector(o.v, seconds); const low = level(o.p.x, o.p.z) + 0.02; if (o.p.y < low) { o.p.y = low; o.v.y = Math.abs(o.v.y) * 0.45; o.v.x *= 0.7; o.v.z *= 0.7; } const fast = o.v.length(), thin = 0.012 * Math.min(1, o.life * 4); this.mesh.setMatrixAt(n++, matrix.compose(o.p, turn.setFromUnitVectors(UP, axis.copy(o.v).divideScalar(fast || 1)), at.set(thin, Math.max(0.02, fast * 0.022), thin))); }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
/** Lamps on wires from post to post, which swing a little in the wind. */
function strings(much: number, now: Node<'float'>): Group {
  const root = new Group(), posts = LAMPS.map(([x, z]) => new Vector3(x, level(x, z) + LAMP_HIGH + 0.05, z)), runs: [Vector3, Vector3][] = [[posts[2]!, posts[0]!], [posts[0]!, posts[1]!], [posts[1]!, posts[3]!]], wires: BufferGeometry[] = [], bulbs: BufferGeometry[] = [];
  /** Every point knows the two posts of its string. */ const between = (g: BufferGeometry, a: Vector3, b: Vector3) => { const n = g.getAttribute('position').count; for (const [name, p] of [['postA', a], ['postB', b]] as const) g.setAttribute(name, new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => p.getComponent(i % 3)), 3)); return g; };
  for (const [a, b] of runs) { const long = a.distanceTo(b), line = Array.from({ length: 25 }, (_, n) => { const k = n / 24; return a.clone().lerp(b, k).setY(a.y + (b.y - a.y) * k - long * 0.045 * 4 * k * (1 - k)); }), curve = new CatmullRomCurve3(line); wires.push(between(new TubeGeometry(curve, 48, 0.012, 4), a, b)); const count = Math.round(long / 1.25); for (let n = 1; n < count; n++) { const p = curve.getPointAt(n / count); bulbs.push(between(new SphereGeometry(0.055, 8, 6).scale(1, 1.3, 1).translate(p.x, p.y - 0.09, p.z) as BufferGeometry, a, b)); } }
  const sway = vec3(WIND.x, 0, WIND.z).mul(sin(now.mul(1.3).add(positionLocal.x.mul(0.15)).add(positionLocal.z.mul(0.1))).mul(0.06).add(0.05)), sag = float(LEVEL + LAMP_HIGH).sub(positionLocal.y).max(0);
  // The camera may pass close by a string. Then all of it gets thinner at once and is gone, so that it never lies across the picture.
  const from = attribute('postA', 'vec3') as unknown as Node<'vec3'>, way = (attribute('postB', 'vec3') as unknown as Node<'vec3'>).sub(from).toVar(), off = cameraPosition.sub(from).toVar(), part = off.dot(way).div(way.dot(way)).clamp(0, 1).toVar(), hangs = part.mul(part.oneMinus()).mul(4 * 0.045).mul(length(way));
  const there = smoothstep(6, 11, length(off.sub(way.mul(part)).add(vec3(0, hangs, 0)))), seen = varying(there), thinner = (thick: number) => normalLocal.mul(there.oneMinus().mul(thick));
  const black = new MeshStandardNodeMaterial({ color: 0x0c0d0e, roughness: 0.8 }); black.positionNode = positionLocal.add(sway.mul(sag)).sub(thinner(0.012)) as unknown as typeof positionLocal; root.add(new Mesh(mergeGeometries(wires)!, black));
  const warm = new MeshStandardNodeMaterial({ color: 0x40301c, roughness: 0.3 }); warm.emissiveNode = vec3(1, 0.56, 0.2).mul(mix(1.4, 9, much)) as unknown as Node<'vec3'>; warm.positionNode = positionLocal.add(sway.mul(sag)).sub(thinner(0.055)) as unknown as typeof positionLocal;
  black.maskNode = warm.maskNode = seen.greaterThan(0.03);
  root.add(new Mesh(mergeGeometries(bulbs)!, warm)); return root;
}
/** A flag on a pole beside the office, in the colours of the truck. */
function flag(now: Node<'float'>): Group {
  const root = new Group(), pole = new Mesh(mergeGeometries([new CylinderGeometry(0.045, 0.07, 9, 12).translate(0, 4.5, 0), new SphereGeometry(0.1, 12, 8).translate(0, 9.05, 0)])!, new MeshStandardMaterial({ color: 0xd8dcdf, roughness: 0.4, metalness: 0.3 })), cloth = new MeshStandardNodeMaterial({ roughness: 0.85, side: 2 }), u = uv();
  const k = u.x, wave = sin(k.mul(8).sub(now.mul(6.2)).add(u.y.mul(1.2))).mul(0.16).add(sin(k.mul(15).sub(now.mul(9.1))).mul(0.05)).mul(k.sqrt()); cloth.positionNode = positionLocal.add(vec3(0, k.mul(k).mul(-0.22), wave)) as unknown as typeof positionLocal;
  const lean = cos(k.mul(8).sub(now.mul(6.2)).add(u.y.mul(1.2))).mul(0.5).mul(k.sqrt()); cloth.colorNode = mix(vec3(0.62, 0.05, 0.02), vec3(0.9, 0.9, 0.88), step(abs(u.y.sub(0.5)), 0.17)).mul(lean.mul(0.35).add(0.9));
  const sheet = new Mesh(new PlaneGeometry(2.4, 1.4, 28, 6).translate(1.25, 8.15, 0), cloth); sheet.castShadow = pole.castShadow = true; root.add(pole, sheet); root.position.set(-18.2, level(-18.2, 23.4) - 0.05, 23.4); root.rotation.y = Math.atan2(-WIND.z, WIND.x); return root;
}
/** Ravens that circle over the yard. */
function ravens(now: Node<'float'>): Mesh {
  const wing = (s: number) => { const g = new PlaneGeometry(0.52, 0.24, 2, 1).rotateX(-Math.PI / 2).translate(s * 0.3, 0, 0); return g; }, g = mergeGeometries([new ConeGeometry(0.07, 0.56, 6).rotateX(Math.PI / 2), new PlaneGeometry(0.16, 0.24).rotateX(-Math.PI / 2).translate(0, 0, -0.34), wing(1), wing(-1)].map((p) => (p.index ? p.toNonIndexed() : p)))!;
  const m = new MeshStandardNodeMaterial({ color: 0x07080a, roughness: 0.55, side: 2 }), n = float(instanceIndex), k = n.mul(2.399), r = n.mul(1.7).mod(9).add(17), pace = float(0.23).sub(n.mod(4).mul(0.018)), a = now.mul(pace).add(k).toVar(), p = positionLocal;
  // They beat their wings for a while and then glide.
  const beats = smoothstep(-0.1, 0.5, sin(now.mul(0.7).add(k.mul(3)))), flap = sin(now.mul(13).add(k.mul(5))).mul(beats).mul(0.5).add(0.12), up = abs(p.x).mul(flap), lean = float(0.35), x = p.x.mul(cos(lean)).sub(up.mul(sin(lean))), y = p.x.mul(sin(lean)).add(up.mul(cos(lean))).add(p.y), ahead = p.z;
  const s = sin(a), c = cos(a), place = vec3(c.mul(r).add(sin(now.mul(0.05).add(k)).mul(5)), sin(now.mul(0.31).add(k.mul(2))).mul(1.6).add(n.mod(5).mul(1.1)).add(LEVEL + 15), s.mul(r).add(6));
  m.positionNode = place.add(vec3(x.mul(c).negate().sub(ahead.mul(s)), y, x.mul(s).negate().add(ahead.mul(c)))) as unknown as typeof positionLocal; const mesh = new InstancedMesh(g, m, 9); for (let i = 0; i < 9; i++) mesh.setMatrixAt(i, matrix.identity()); mesh.frustumCulled = false; return mesh;
}
/** Houses on the other side of the bay with a fire in the stove: x, height of the chimney, z. */
const SMOKE = [[-78, 10.1, -62], [-98, 10.2, -40], [78, 11.5, -72], [104, 10.2, -52]] as const;

export class Extras {
  readonly root = new Group(); private readonly cones: Cones; private readonly sparks = new Sparks(); private readonly now = uniform(0); private breath = 0;
  /** `lamps`: how much they are needed, 0 to 1. `real`: the houses of the Arctic Factory stand there. */ private readonly real: boolean;
  constructor(yard: Yard, lamps: number, real: boolean) { this.real = real; this.cones = new Cones(yard); const now = this.now as unknown as Node<'float'>; this.root.add(this.cones.mesh, this.sparks.mesh, strings(lamps, now), flag(now), ravens(now)); }
  clear() { this.cones.clear(); this.sparks.clear(); }
  torn(x: number, z: number, vx: number, vz: number) { this.sparks.torn(at.set(x, level(x, z) + 0.25, z).clone(), vx, vz); }
  /** `mouth`: where the driver breathes out. */
  update(time: number, seconds: number, car: Car, gas: number, powder: Powder, mouth: Vector3) {
    this.now.value = time; this.sparks.update(seconds); this.cones.update(car, seconds); if (!seconds) return;
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw), drift = { vx: WIND.x * 0.8, vz: WIND.z * 0.8 };
    // The engine is cold: it steams at the tail, more with the foot down.
    powder.emit(50, { kind: 'powder', count: seconds * (10 + gas * 34), x: car.x - s * 2.75 + c * 0.55, y: car.y - 0.38, z: car.z - c * 2.75 - s * 0.55, vx: car.vx * 0.4 - s * (1 + gas * 1.6), vy: 0.35, vz: car.vz * 0.4 - c * (1 + gas * 1.6), wide: 0.08, wild: 0.3, size: 0.17, life: 1.3 });
    this.breath += seconds; const part = this.breath % 2.9; if (part < 0.55) powder.emit(51, { kind: 'powder', count: seconds * 34 * (1 - part), x: mouth.x, y: mouth.y, z: mouth.z, vx: car.vx * 0.6 + s * 0.9, vy: 0.12, vz: car.vz * 0.6 + c * 0.9, wide: 0.05, wild: 0.18, size: 0.14, life: 1.1 });
    if (this.real) SMOKE.forEach(([x, y, z], n) => { powder.emit(52 + n, { kind: 'powder', count: seconds * 3.2, x, y, z, ...drift, vy: 1.5, wide: 0.2, wild: 0.25, size: 0.75, life: 5.5 }); });
  }
}
