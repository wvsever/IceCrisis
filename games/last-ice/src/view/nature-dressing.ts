import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3, type BufferGeometry, type Material, type Texture } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { SHARE } from './light-shade';
import { chance } from './nature-relief';
import type { Stage } from './stage';
import { chunk, icicle, rough, type Spot } from './terrain';
import { abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, float, Fn, length, max, mod, normalize, normalViewGeometry, positionGeometry, positionView, pow, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from './tsl';

const UP = new Vector3(0, 1, 0);
type Place = { at: Vector3; turn: Quaternion; size: Vector3 };

/** Many copies of one shape with one call. */
export function many(stage: Stage, shape: BufferGeometry, material: Material, places: Place[], shadows = true): InstancedMesh {
  const mesh = new InstancedMesh(shape, material, places.length), m = new Matrix4();
  places.forEach((p, n) => mesh.setMatrixAt(n, m.compose(p.at, p.turn, p.size)));
  mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.computeBoundingSphere(); stage.scene.add(mesh); return mesh;
}
/** Things too small to be missed in a mirror. */
export const SMALL: Mesh[] = [];
/** Draws them per stretch of the level, so that what is out of view costs nothing. */
export function spread(stage: Stage, shape: BufferGeometry, material: Material, places: Place[], shadows: boolean, size = 24, mirrored = false) {
  const parts = new Map<string, Place[]>();
  for (const p of places) { const key = `${Math.floor(p.at.x / size)},${Math.floor(p.at.z / size)}`, list = parts.get(key); if (list) list.push(p); else parts.set(key, [p]); }
  for (const list of parts.values()) { const m = many(stage, shape, material, list, shadows); if (!mirrored) SMALL.push(m); }
}
const tumble = (random: () => number) => new Quaternion().set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();

/** Broken bits at the feet of the walls, mostly inside the hollow that the wall leaves, so that nothing stands in her way. */
export function rubble(stage: Stage, feet: Spot[], ice: Material, share: number, extra: Place[] = []) {
  const random = chance(77), places: Place[] = extra;
  for (const f of feet) {
    // In heaps, not in a row.
    if (rough(f.at[0] * 1.3, 0, f.at[2] * 1.3) < 0.62 - share) continue;
    for (let n = random() < 0.45 ? 1 : 0; n < 1; n++) {
      const s = 0.1 + random() ** 2.5 * 0.5, back = s * 0.42 - 0.1 + random() * 0.25, slide = (random() - 0.5) * 0.9, l = Math.hypot(...f.out);
      places.push({ at: new Vector3(f.at[0] - (f.out[0] / l) * back + (f.out[1] / l) * slide, f.at[1] + s * 0.24, f.at[2] - (f.out[1] / l) * back + (f.out[0] / l) * slide), turn: tumble(random), size: new Vector3(s, s * (0.5 + random() * 0.4), s) });
    }
  }
  pieces(stage, ice, places);
}

/** Lumps of ice; only the larger ones get the finer shape. */
export function pieces(stage: Stage, ice: Material, places: Place[], shadows = true) {
  for (const big of [true, false]) { const some = places.filter((p) => p.size.x > 0.3 === big); if (some.length) spread(stage, chunk(big ? 3 : 6, big ? 2 : 1), ice, some, shadows, 16, true); }
}

/** Icicles along undersides, well above her head. */
export function fringe(stage: Stage, eaves: Spot[], ice: Material) {
  const random = chance(5), places: Place[] = [];
  for (const e of eaves) {
    if (e.high < 3.4 || rough(e.at[0] * 1.7, e.at[1], e.at[2] * 1.7) < 0.42) continue;
    for (let n = random() < 0.35 ? 1 : 0; n < 1; n++) {
      const long = Math.min(e.high - 2.9, 0.15 + random() ** 2 * 1.3), w = 0.35 + long * 0.45, l = Math.hypot(...e.out), slide = (random() - 0.5) * 0.7;
      places.push({ at: new Vector3(e.at[0] - (e.out[0] / l) * (0.05 + random() * 0.2) + (e.out[1] / l) * slide, e.at[1] + 0.06, e.at[2] - (e.out[1] / l) * (0.05 + random() * 0.2) + (e.out[0] / l) * slide), turn: new Quaternion().setFromAxisAngle(UP, random() * 6.3), size: new Vector3(w, long, w) });
    }
  }
  if (places.length) spread(stage, icicle(8, 9), ice, places, false);
}

/** A thin floe with an uneven outline, snow on top and a bevelled, broken edge. */
export function floe(sides = 13, seed = 1): BufferGeometry {
  const random = chance(seed * 131 + 7), g = new CylinderGeometry(0.5, 0.5, 0.32, sides, 3), p = g.attributes.position!, k = Array.from({ length: sides }, () => 0.78 + random() * 0.3), inner = [0.96, 1, 0.97, 0.88];
  for (let n = 0; n < p.count; n++) {
    const x = p.getX(n), z = p.getZ(n), r = Math.hypot(x, z); if (r < 0.01) continue;
    const side = Math.round((Math.atan2(x, z) / (Math.PI * 2)) * sides + sides) % sides, row = Math.round((0.16 - p.getY(n)) / 0.32 * 3), q = k[side]! * inner[row]!;
    p.setXYZ(n, x * q, p.getY(n), z * q * 0.82);
  }
  g.computeVertexNormals(); return g;
}

/** Beams where the sky shines in, with slow streaks. */
export function beams(stage: Stage, noise: Texture, from: Vector3, sun: Vector3, wide: readonly (readonly [number, number, number])[], long: number) {
  const time = uniform(0), picture = texture(noise);
  const m = Object.assign(new NodeMaterial(), { name: 'sunbeams', transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, forceSinglePass: true, fog: false, lights: false, fragmentNode: Fn(() => {
    const u = uv(), v = positionView.negate(), e = abs(dot(normalize(normalViewGeometry), normalize(v))), k = picture.sample(vec2(u.x.add(time.mul(0.002)), u.y.mul(0.06))).r, s = picture.sample(vec2(u.x.mul(2).sub(time.mul(0.003)), u.y.mul(0.1).add(0.4))).r;
    return vec4(vec3(0.74, 0.86, 1).mul(pow(e, 2.2)).mul(0.1).mul(smoothstep(0.15, 0.85, k.mul(0.6).add(s.mul(0.5)))).mul(smoothstep(0, 0.45, u.y)).mul(smoothstep(0.8, 1, u.y).oneMinus()).mul(smoothstep(1, 7, length(v))), 1);
  })() });
  for (const [r, x, z] of wide) { const s = new Mesh(new CylinderGeometry(r, r * 1.25, long, 28, 1, true), m); s.position.copy(from).addScaledVector(sun, -long * 0.38).add(new Vector3(x, 0, z)); s.quaternion.setFromUnitVectors(UP, sun); stage.scene.add(s); }
  stage.each((f) => { time.value = f.time; });
}

/** Fine ice dust that hangs in the air around the camera; it shows where light falls on it. */
export class Dust {
  private readonly u = { time: uniform(0), eye: uniform(new Vector3()), show: uniform(0) };
  constructor(stage: Stage, count = 420) {
    const random = chance(3), at = new Float32Array(count * 3).map(() => random()), g = new InstancedBufferGeometry(), quad = new PlaneGeometry(); g.setIndex(quad.index); g.setAttribute('position', quad.attributes.position!); g.setAttribute('place', new InstancedBufferAttribute(at, 3)); g.instanceCount = count;
    const { time, eye, show } = this.u, place = attribute('place', 'vec3'), box = vec3(16, 9, 16);
    const drift = place.mul(box).add(vec3(0.12, -0.05, 0.08).mul(time)).add(sin(place.zxy.mul(40).add(time.mul(0.3))).mul(0.25)), p = cameraViewMatrix.mul(vec4(eye.add(mod(drift.sub(eye), box)).sub(box.mul(0.5)), 1)), z = p.z.negate();
    const bright = varying(smoothstep(0.4, 1.5, z).mul(smoothstep(4, 8, z).oneMinus()).mul(pow(sin(time.mul(place.x.add(0.6)).add(place.y.mul(60))).mul(0.5).add(0.5), 4).mul(0.65).add(0.35)));
    // A square of so many points of the picture that faces the camera.
    const spot = cameraProjectionMatrix.mul(p), size = clamp(place.z.add(0.5).mul(9).div(max(z, 0.1)), 1.2, 5);
    const m = Object.assign(new NodeMaterial(), { name: 'dust',
      transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, lights: false, vertexNode: spot.add(vec4(positionGeometry.xy.mul(size).mul(2).div(SHARE.size).mul(spot.w), 0, 0)),
      fragmentNode: vec4(uniform(new Color(0xcfe6f2)).mul(bright).mul(show).mul(smoothstep(float(0.1), 0.5, length(positionGeometry.xy)).oneMinus()), 1),
    });
    const dust = new Mesh(g, m); dust.frustumCulled = false; stage.scene.add(dust);
  }
  update(time: number, eye: Vector3, show: number) { this.u.time.value = time; this.u.eye.value.copy(eye); this.u.show.value = show; }
}
