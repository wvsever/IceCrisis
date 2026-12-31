/** What floats, burns and splashes on the platform course and is made by the game itself. */
import { AdditiveBlending, CapsuleGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type Material, type Texture } from 'three';
import { MeshStandardNodeMaterial, NodeMaterial, type Node } from 'three/webgpu';
import { float, Fn, instanceIndex, mix, positionLocal, smoothstep, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { waterAt, type Fall } from '../sim/calving.ts';
import { LEG_PLACES, SLALOM } from '../sim/slalom.ts';
import { hung } from './banner.ts';
import { oceanOf } from './ocean.ts';
import { GATE } from './slalom-plan.ts';
import { DROP, MIST, SHEET } from './jets.ts';
import type { Spray } from './spray.ts';
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';

const { LENGTH, SHORE, pointAt, sea } = SLALOM, UP = new Vector3(0, 1, 0);

/** An orange boom along both sides, where the course ends. The graphics card lays every point of it on the waves, so it bends with them. */
export function boom() {
  const at: Matrix4[] = [], one = new Vector3(1, 1, 1), turn = new Quaternion(), LONG = 2.3;
  for (const side of [-1, 1]) {
    let last: { x: number; z: number } | null = null;
    for (let s = 0; s < LENGTH; s += 0.25) {
      const p = pointAt(s, side * (SHORE + 1.4)); if (last && Math.hypot(p.x - last.x, p.z - last.z) < LONG) continue;
      const from = last ?? p; last = p; if (from === p || LEG_PLACES.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < l.radius + 2.2)) continue;
      at.push(new Matrix4().compose(new Vector3((from.x + p.x) / 2, 0, (from.z + p.z) / 2), turn.setFromAxisAngle(UP, Math.atan2(p.x - from.x, p.z - from.z)), one));
    }
  }
  const m = new MeshStandardNodeMaterial({ roughness: 0.55 }), open = oceanOf(sea!);
  m.positionNode = Fn(() => { const p = positionLocal.toVar(); return p.add(vec3(0, open(p.xz).x.add(0.07), 0)); })();
  // Every tenth float is white, so you see how fast you go.
  m.colorNode = mix(vec3(0.72, 0.13, 0.018), vec3(0.78, 0.8, 0.8), smoothstep(0.5, 0.6, float(instanceIndex.mod(10).equal(0))));
  const floats = new InstancedMesh(new CapsuleGeometry(0.3, LONG - 0.75, 5, 12, 5).rotateX(Math.PI / 2), m, at.length); at.forEach((p, n) => floats.setMatrixAt(n, p));
  floats.receiveShadow = true; floats.frustumCulled = false; floats.userData.moves = true; return floats;
}

/** The banner over the start hangs on a cable between the two rescue boats, and goes up and down with them. */
export function startWire(cloth: Material) {
  const root = new Group(), [a, b] = GATE, p = pointAt(0), steel = new MeshStandardMaterial({ color: 0x3a3f42, roughness: 0.6, metalness: 0.4 }), flag = hung(cloth), wires = [0, 1].map(() => { const w = new Mesh(new CylinderGeometry(0.035, 0.035, 1, 6).translate(0, 0.5, 0), steel); root.add(w); return w; });
  flag.position.set(p.x, 0, p.z); flag.rotation.y = Math.atan2(p.tx, p.tz); root.add(flag); root.userData.moves = true;
  const ends = [a, b].map((q) => new Vector3(q.x, 9, q.z)), middle = new Vector3(), way = new Vector3();
  return { root, update(falls: readonly Fall[]) {
    ends.forEach((e, n) => { const q = GATE[n]!; e.set(q.x, 9 + waterAt(falls, q.x, q.z, 9), q.z); });
    flag.position.y = (ends[0]!.y + ends[1]!.y) / 2 - 9.2;
    wires.forEach((w, n) => { middle.set(p.x, flag.position.y + 8.9, p.z); way.copy(middle).sub(ends[n]!); w.position.copy(ends[n]!); w.scale.y = way.length(); w.quaternion.setFromUnitVectors(UP, way.normalize()); });
  } };
}

/** A gas flame that leans with the wind, in a glow. */
export function flare(noise: Texture, x: number, y: number, z: number) {
  const root = new Group(), time = shared(0), flame = new NodeMaterial(), glow = new NodeMaterial();
  for (const m of [flame, glow]) { m.transparent = true; m.depthWrite = false; m.fog = false; m.lights = false; m.blending = AdditiveBlending; m.side = DoubleSide; }
  flame.colorNode = Fn(() => {
    const at = uv().toVar(), up = at.y, read = (sx: number, sy: number, pace: number, k: 'r' | 'g') => float((texture(noise, vec2(at.x.mul(sx), up.mul(sy).sub(time.mul(pace)))) as unknown as Node<'vec4'>)[k]);
    const lick = read(0.16, 0.22, 0.62, 'r').sub(0.5).add(read(0.4, 0.5, 1.15, 'g').sub(0.5).mul(0.6)).toVar(), across = at.x.sub(0.5).add(lick.mul(up).mul(0.42)).abs();
    const wide = smoothstep(0, 0.16, up).mul(0.13).add(0.035).mul(smoothstep(0.35, 1.02, up.add(lick.mul(0.55))).oneMinus()).toVar(), body = smoothstep(wide.mul(0.25), wide.add(0.012), across).oneMinus().toVar();
    const heat = body.mul(smoothstep(0.05, 0.95, up).oneMinus().mul(0.75).add(0.25));
    return vec4(mix(vec3(1, 0.23, 0.02), vec3(1, 0.86, 0.5), smoothstep(0.2, 0.8, heat)), body.mul(smoothstep(0, 0.05, up)));
  })();
  glow.colorNode = Fn(() => { const d = uv().sub(0.5).length().mul(2); return vec4(vec3(1, 0.42, 0.12), smoothstep(0, 1, d).oneMinus().pow(3).mul(0.3)); })();
  const fire = new Mesh(new PlaneGeometry(13, 17).translate(0, 8, 0), flame), halo = new Mesh(new PlaneGeometry(44, 44), glow); halo.position.y = 6; halo.renderOrder = 3; fire.renderOrder = 4; root.add(halo, fire);
  root.position.set(x, y, z); root.userData.moves = true; for (const o of [fire, halo]) { o.userData.moves = true; o.frustumCulled = false; }
  return { root, update(t: number, eye: Vector3) { time.value = t; root.rotation.set(0, Math.atan2(eye.x - x, eye.z - z), -0.28 * Math.cos(Math.atan2(eye.x - x, eye.z - z))); } };
}

/** Waves that run up against the legs throw water into the air. */
export class Legs {
  private readonly was = LEG_PLACES.map(() => 0); private readonly spray: Spray;
  constructor(spray: Spray) { this.spray = spray; }
  update(falls: readonly Fall[], eye: Vector3, seconds: number) {
    if (seconds <= 0) return;
    const { waves, top } = sea!, { kx, kz } = waves[0]!, k = Math.hypot(kx, kz), wx = kx / k, wz = kz / k;
    LEG_PLACES.forEach((l, n) => {
      const x = l.x - wx * l.radius, z = l.z - wz * l.radius, h = waterAt(falls, x, z, 9) / top, far = Math.hypot(eye.x - x, eye.z - z), was = this.was[n]!; this.was[n] = h;
      if (far > 130 || h < 0.12 || h <= was) return;
      // The whole front of the leg is hit, more in the middle than at its sides.
      const hard = (h - 0.1) * (1 - far / 160), r = l.radius * (l.platform.kind === 'wellhead' ? 0.8 : 1), level = h * top;
      for (let m = 0; m < 3; m++) {
        const a = (Math.random() + Math.random() - 1) * 1.3, c = Math.cos(a), s = Math.sin(a), ox = -(wx * c - wz * s), oz = -(wz * c + wx * s), from = { x: l.x + ox * r + oz * r * 0.4, y: level + 0.1, z: l.z + oz * r - ox * r * 0.4, ax: -oz * r * 0.8, az: ox * r * 0.8, wide: 0.3, tall: 0.4, ox: ox * 3, oz: oz * 3, loose: 1.4, floor: level };
        this.spray.jet({ ...from, kind: DROP, count: hard * seconds * 1700, up: 3 + 8 * h, size: 0.05, life: 1.7 }); this.spray.jet({ ...from, kind: SHEET, count: hard * seconds * 60, up: 2.5 + 6 * h, size: 0.5, life: 0.8 }); this.spray.jet({ ...from, kind: MIST, count: hard * seconds * 9, up: 2 + 3 * h, size: 1, life: 2.4 });
      }
    });
  }
}
