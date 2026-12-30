import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, Points, Quaternion, ShaderMaterial, Vector3, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chance } from './nature-relief';
import type { Stage } from './stage';
import { chunk, icicle, rough, type Spot } from './terrain';

const UP = new Vector3(0, 1, 0);
type Place = { at: Vector3; turn: Quaternion; size: Vector3 };

/** Many copies of one shape with one call. */
export function many(stage: Stage, shape: BufferGeometry, material: Material, places: Place[], shadows = true): InstancedMesh {
  const mesh = new InstancedMesh(shape, material, places.length), m = new Matrix4();
  places.forEach((p, n) => mesh.setMatrixAt(n, m.compose(p.at, p.turn, p.size)));
  mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.computeBoundingSphere(); stage.scene.add(mesh); return mesh;
}
const tumble = (random: () => number) => new Quaternion().set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();

/** Broken bits at the feet of the walls, mostly inside the hollow that the wall leaves, so that nothing stands in her way. */
export function rubble(stage: Stage, feet: Spot[], ice: Material, share: number, extra: Place[] = []) {
  const random = chance(77), places: Place[] = extra;
  for (const f of feet) {
    // In heaps, not in a row.
    if (rough(f.at[0] * 1.3, 0, f.at[2] * 1.3) < 0.62 - share) continue;
    for (let n = 0; n < 2; n++) {
      const s = 0.1 + random() ** 2.5 * 0.5, back = s * 0.42 - 0.1 + random() * 0.25, slide = (random() - 0.5) * 0.9, l = Math.hypot(...f.out);
      places.push({ at: new Vector3(f.at[0] - (f.out[0] / l) * back + (f.out[1] / l) * slide, f.at[1] + s * 0.16, f.at[2] - (f.out[1] / l) * back + (f.out[0] / l) * slide), turn: tumble(random), size: new Vector3(s, s * (0.5 + random() * 0.4), s) });
    }
  }
  pieces(stage, ice, places);
}

/** Lumps of ice; only the larger ones get the finer shape. */
export function pieces(stage: Stage, ice: Material, places: Place[], shadows = true) {
  for (const big of [true, false]) { const some = places.filter((p) => p.size.x > 0.3 === big); if (some.length) many(stage, chunk(big ? 3 : 6, big ? 1 : 0), ice, some, shadows); }
}

/** Icicles along undersides, well above her head. */
export function fringe(stage: Stage, eaves: Spot[], ice: Material) {
  const random = chance(5), places: Place[] = [];
  for (const e of eaves) {
    if (e.high < 3.4 || rough(e.at[0] * 1.7, e.at[1], e.at[2] * 1.7) < 0.42) continue;
    for (let n = 0; n < 3; n++) {
      const long = Math.min(e.high - 2.9, 0.15 + random() ** 2 * 1.3), w = 0.35 + long * 0.45, l = Math.hypot(...e.out), slide = (random() - 0.5) * 0.7;
      places.push({ at: new Vector3(e.at[0] - (e.out[0] / l) * (0.05 + random() * 0.2) + (e.out[1] / l) * slide, e.at[1] + 0.06, e.at[2] - (e.out[1] / l) * (0.05 + random() * 0.2) + (e.out[0] / l) * slide), turn: new Quaternion().setFromAxisAngle(UP, random() * 6.3), size: new Vector3(w, long, w) });
    }
  }
  if (places.length) many(stage, icicle(5, 3), ice, places, false);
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

/** A cluster of clear crystals on its foot. */
export function crystals(): BufferGeometry {
  const random = chance(19), parts: BufferGeometry[] = [];
  for (let n = 0; n < 9; n++) {
    const s = n ? 0.35 + random() * 0.6 : 1.15, w = 0.09 + s * 0.08, g = new CylinderGeometry(w * 0.72, w, s, 6, 1).translate(0, s / 2, 0), tip = new CylinderGeometry(0.012, w * 0.72, w * 2.1, 6, 1).translate(0, s + w * 1.05, 0);
    const a = n * 2.4 + random(), t = n ? 0.12 + random() * 0.24 : 0, m = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(UP, new Vector3(Math.sin(a) * t * 2.1, 1, Math.cos(a) * t * 2.1).normalize())).setPosition(Math.sin(a) * t, -0.12, Math.cos(a) * t);
    for (const q of [g, tip]) { const f = q.toNonIndexed(); f.computeVertexNormals(); f.applyMatrix4(m); parts.push(f); }
  }
  const base = chunk(8, 1).scale(0.95, 0.3, 0.85); parts.push(base);
  return mergeGeometries(parts.map((g) => { const c = g.index ? g.toNonIndexed() : g; return c; }));
}

/** Beams where the sky shines in, with slow streaks. */
export function beams(stage: Stage, noise: Texture, from: Vector3, sun: Vector3, wide: readonly (readonly [number, number, number])[], long: number) {
  const m = new ShaderMaterial({
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, uniforms: { uNoise: { value: noise }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 n, v; varying vec2 u; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix * normal; v = -p.xyz; u = uv; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec3 n, v; varying vec2 u; uniform sampler2D uNoise; uniform float uTime; void main(){ float e = abs(dot(normalize(n), normalize(v))); float k = texture2D(uNoise, vec2(u.x * 1.0 + uTime * .002, u.y * .06)).r, s = texture2D(uNoise, vec2(u.x * 2. - uTime * .003, u.y * .1 + .4)).r; gl_FragColor = vec4(vec3(.74,.86,1.) * pow(e, 2.2) * .1 * smoothstep(.15,.85,k * .6 + s * .5) * smoothstep(0., .45, u.y) * smoothstep(1., 0.8, u.y) * smoothstep(1., 7., length(v)), 1.); }',
  });
  for (const [r, x, z] of wide) { const s = new Mesh(new CylinderGeometry(r, r * 1.25, long, 28, 1, true), m); s.position.copy(from).addScaledVector(sun, -long * 0.38).add(new Vector3(x, 0, z)); s.quaternion.setFromUnitVectors(UP, sun); stage.scene.add(s); }
  stage.each((f) => { m.uniforms.uTime!.value = f.time; });
}

/** Fine ice dust that hangs in the air around the camera; it shows where light falls on it. */
export class Dust {
  private readonly u = { uTime: { value: 0 }, uEye: { value: new Vector3() }, uShow: { value: 0 }, uColor: { value: new Color(0xcfe6f2) } };
  constructor(stage: Stage, count = 420) {
    const random = chance(3), at = new Float32Array(count * 3).map(() => random()), g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3));
    const p = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: this.u,
      vertexShader: 'uniform float uTime; uniform vec3 uEye; varying float a; void main(){ vec3 b = vec3(16., 9., 16.), q = position * b + vec3(.12, -.05, .08) * uTime + sin(uTime * .3 + position.zxy * 40.) * .25; q = uEye + mod(q - uEye, b) - b * .5; vec4 p = viewMatrix * vec4(q, 1.); float z = -p.z; a = smoothstep(.4, 1.5, z) * smoothstep(8., 4., z) * (.35 + .65 * pow(.5 + .5 * sin(uTime * (.6 + position.x) + position.y * 60.), 4.)); gl_Position = projectionMatrix * p; gl_PointSize = clamp(9. * (.5 + position.z) / max(z, .1), 1.2, 5.); }',
      fragmentShader: 'uniform float uShow; uniform vec3 uColor; varying float a; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(uColor * a * uShow * smoothstep(.5, .1, r), 1.); }',
    }));
    p.frustumCulled = false; stage.scene.add(p);
  }
  update(time: number, eye: Vector3, show: number) { this.u.uTime.value = time; this.u.uEye.value.copy(eye); this.u.uShow.value = show; }
}
