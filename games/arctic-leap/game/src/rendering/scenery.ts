import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { Course } from '../simulation/course';
import { clamp, createRandom, lerp, type Vec3 } from '../simulation/math';
import { FLOE_SHAPES } from '../simulation/shapes';
import { decorate, icePose, type FarBerg, type IcePiece } from '../world/decoration';
import { airAt } from './film';
import { createPanorama } from './panorama';
import { brokenIce, iceVariant, ICE_VARIANTS } from './brash-ice';
import type { Quality, QualityName } from './quality';
import { SKY_GLSL, SUN_COLOR } from './sky';

/** Quality changes how much is drawn, never where: each level shows the first part of the same lists. */
export const SCENERY: Record<QualityName, { ice: number; farBergs: number; columns: number }> = {
  low: { ice: 0.35, farBergs: 7, columns: 4096 },
  medium: { ice: 0.65, farBergs: 10, columns: 4096 },
  high: { ice: 1, farBergs: 13, columns: 8192 },
};

const NOISE_GLSL = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

const shared = { uSunColor: { value: SUN_COLOR } };

/** Everything that is only there to be looked at: land, icebergs, broken ice and the finish flag. It never touches the rules. */
export class Scenery {
  readonly group = new Group();
  /** Belongs on the last floe. */
  readonly flag: Object3D;
  /** Too small or too flat to be worth drawing in the water's reflection. */
  readonly unreflected: Object3D[];
  /** The larger icebergs, one object each. */
  readonly icebergs: Object3D[];
  private readonly land: Mesh;
  private readonly ice: { mesh: InstancedMesh; pieces: IcePiece[] }[];
  private readonly slush: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly cloth: { mesh: Mesh<BufferGeometry>; rest: Float32Array };

  constructor(course: Course, quality: Quality, assets: AssetLibrary) {
    const plan = decorate(course), level = SCENERY[quality.name];
    this.land = createPanorama(plan.horizon, level.columns);
    this.icebergs = plan.nearBergs.map((b) => {
      const berg = assets.create('iceberg');
      berg.position.set(b.x, -0.3, b.z);
      berg.rotation.y = b.yaw;
      berg.scale.set(...b.scale);
      return berg;
    });
    this.slush = slush(this.icebergs);
    const pieces = plan.ice.slice(0, Math.round(plan.ice.length * level.ice));
    this.ice = Array.from({ length: ICE_VARIANTS }, (_, variant) => pieces.filter((p) => iceVariant(p) === variant))
      .flatMap((batch, variant) => batch.length ? [brokenIce(variant, batch)] : []);
    this.flag = new Group();
    this.cloth = pennant();
    this.flag.position.set(plan.flag.x, FLOE_SHAPES[course.floes.at(-1)!.model].top, plan.flag.z);
    this.flag.add(this.cloth.mesh);
    this.unreflected = [this.slush, ...this.ice.map((i) => i.mesh)];
    this.group.add(this.land, farBergs(plan.farBergs.slice(0, level.farBergs)), ...this.icebergs, ...this.unreflected);
  }

  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly lean = new Quaternion();
  private readonly axis = new Vector3();
  private readonly place = new Vector3();
  private readonly size = new Vector3();
  private readonly up = new Vector3(0, 1, 0);

  /** `time` is game time, so the scenery stands still while the game is paused. */
  update(time: number, bear: Vec3) {
    this.land.position.x = bear.x;
    this.land.position.z = bear.z;
    this.slush.material.uniforms.uTime!.value = time;
    for (const { mesh, pieces } of this.ice) {
      pieces.forEach((piece, i) => {
        const p = icePose(piece, time);
        this.turn.setFromAxisAngle(this.up, p.yaw);
        this.lean.setFromAxisAngle(this.axis.set(Math.cos(p.tiltTowards), 0, Math.sin(p.tiltTowards)), p.tilt);
        mesh.setMatrixAt(i, this.matrix.compose(this.place.set(p.x, p.y, p.z), this.lean.multiply(this.turn), this.size.set(piece.size, piece.height, piece.size * 0.8)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    wave(this.cloth, time);
  }

  /** Geometry, materials and textures are released with the scene. */
  dispose() { for (const { mesh } of this.ice) mesh.dispose(); }
}

function geometryOf(positions: number[], index: number[], colors?: number[]): BufferGeometry {
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)).setIndex(index);
  if (colors) geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  return geometry;
}

const bergVertex = /* glsl */ `
attribute vec3 aLocal;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
void main() {
  vWorld = position;
  vNormal = normal;
  vLocal = aLocal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
/** `vLocal` holds metres along the outline, metres above the water and a number that differs per iceberg. */
const bergFragment = /* glsl */ `
${SKY_GLSL}
${NOISE_GLSL}
uniform vec3 uSunColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
float cracks(vec2 q, float broad, float sharp) { return 0.55 * noise(q * vec2(0.23, 0.05) + broad * 0.6) + 0.45 * mix(0.5, noise(q * vec2(0.62, 0.05) + broad * 0.6), sharp); }
void main() {
  vec3 n = normalize(vNormal), view = vWorld - cameraPosition;
  float distance = length(view), wall = 1.0 - smoothstep(0.35, 0.8, n.y);
  // World-space projection avoids a texture discontinuity at the perimeter seam.
  vec2 q = vec2(vWorld.x * 0.83 + vWorld.z * 0.56, vWorld.y) + vLocal.z * 37.0;
  // Rough snow on top; cracks and bands on the walls. Detail smaller than a pixel would shimmer.
  float broad = noise(vWorld.xz * 0.16 + q.y * 0.1), sharp = 1.0 - smoothstep(0.25, 0.9, length(fwidth(q)));
  float fine = noise(q * vec2(0.17, 0.16) + broad), relief = cracks(q, broad, sharp);
  vec3 side = normalize(vec3(n.z, 0.0, -n.x) + 1e-4);
  n = normalize(n - wall * 0.9 * side * (cracks(q + vec2(0.5, 0.0), broad, sharp) - cracks(q - vec2(0.5, 0.0), broad, sharp)));
  vec2 p = vWorld.xz * 0.35;
  float drift = noise(p);
  n = normalize(n - (1.0 - wall) * 0.5 * vec3(noise(p + vec2(0.3, 0.0)) - drift, 0.0, noise(p + vec2(0.0, 0.3)) - drift));
  relief = mix(drift, relief, wall);
  float sun = max(dot(n, SUN), 0.0), hollow = smoothstep(0.15, 0.6, relief);
  vec3 snow = vec3(0.84, 0.89, 0.94), ice = mix(vec3(0.20, 0.45, 0.62), vec3(0.62, 0.78, 0.87), smoothstep(0.2, 0.75, 0.5 * fine + 0.5 * relief));
  // Compressed blue-ice strata and wind-scoured snow on sloping shoulders.
  float strata = 0.5 + 0.5 * sin(q.y * 1.65 + broad * 4.0 + fine * 0.65);
  float band = smoothstep(0.65, 0.95, strata) * sharp;
  ice *= 1.0 - 0.13 * band;
  float exposed = wall * (0.55 + 0.45 * (1.0 - hollow));
  exposed = clamp(exposed + 0.20 * (1.0 - wall) * smoothstep(0.55, 0.8, drift), 0.0, 1.0);
  vec3 body = mix(snow, ice, exposed);
  vec3 color = body * (uSunColor * 1.0 * sun + vec3(0.24, 0.38, 0.58) * (0.65 + 0.35 * n.y) * mix(0.75, 1.0, hollow));
  // Washed smooth and wet by the sea.
  float wet = 1.0 - smoothstep(0.2, 1.6 + fine, vWorld.y);
  color = mix(color, vec3(0.10, 0.33, 0.42), wet * 0.6);
  float haze = ${airAt('distance')};
  haze = mix(haze, 1.0, 0.45 * exp(-max(vWorld.y, 0.0) * 0.5) * smoothstep(120.0, 400.0, distance));
  color = mix(color, skyColor(normalize(vec3(view.x, 0.012 * distance, view.z))), haze);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Icebergs too far away to need a model: four families of outline, each one different, in a single mesh. */
export function farBergGeometry(bergs: readonly FarBerg[]): BufferGeometry {
  const positions: number[] = [], local: number[] = [], index: number[] = [], spokes = 30;
  const rings = [[1.02, -0.1], [1, 0.12], [0.975, 0.55], [0.94, 0.88], [0.86, 1], [0.6, 1], [0.3, 1]] as const;
  for (const b of bergs) {
    const random = createRandom(b.seed), first = positions.length / 3, waves = Array.from({ length: 6 }, (_, i) => [i + 2, (0.16 / (i + 1.5)) * (0.4 + random()), random() * 7] as const);
    const chips = Array.from({ length: spokes }, () => random() - 0.5);
    const outline = (a: number) => 1 + waves.reduce((sum, [n, h, p]) => sum + h * Math.sin(n * a + p), 0);
    const peaks = Array.from({ length: b.kind === 'peaks' ? 4 : 2 }, (_, i) => ({ x: random() * 1.3 - 0.65, z: random() * 0.9 - 0.45, high: i ? 0.45 + 0.4 * random() : 1, wide: 0.22 + 0.22 * random() }));
    const lean = random() * 0.3, bumps = [random() * 7, random() * 7, random() * 7];
    const fracture = random() * 2 * Math.PI, shelf = 0.04 + random() * 0.06;
    const profile = b.kind === 'table' ? 0.22 : b.kind === 'peaks' ? 1 : b.kind === 'wedge' ? 0.7 : 0.5;
    /** Share of the full height, over a disc of radius 1. */
    const top = (x: number, z: number) => {
      const rough = 0.05 * Math.sin(5.1 * x + bumps[0]!) * Math.sin(4.3 * z + bumps[1]!) + 0.03 * Math.sin(11 * x + 7 * z + bumps[2]!);
      const peak = peaks.reduce((most, p) => Math.max(most, p.high * Math.exp(-(((x - p.x) / p.wide) ** 2 + ((z - p.z) / (p.wide * 1.4)) ** 2))), 0);
      if (b.kind === 'table') return 0.86 + lean * 0.35 * x + rough * 0.7 - 0.14 * Math.exp(-(((x + z * 0.45 - 0.25) / 0.16) ** 2));
      if (b.kind === 'peaks') return 0.26 + 0.74 * peak + rough * 1.6;
      if (b.kind === 'wedge') return 0.24 + 0.72 * smoothRise((x + 0.8) / 1.5) + rough * 1.2;
      return 0.35 + 0.6 * Math.sqrt(Math.max(0, 1 - (x * x + z * z) * 0.95)) + 0.12 * peak + rough;
    };
    const cos = Math.cos(b.yaw), sin = Math.sin(b.yaw), add = (x: number, z: number, y: number, along: number) => {
      const px = (x * b.width) / 2, pz = (z * b.depth) / 2;
      positions.push(b.x + px * cos + pz * sin, y, b.z - px * sin + pz * cos);
      local.push(along, y, (b.seed % 1000) / 100);
    };
    rings.forEach(([reach, rise], r) => {
      for (let s = 0; s <= spokes; s++) {
        const a = ((s % spokes) / spokes) * 2 * Math.PI;
        // Broad calving scars and intermittent ledges, fading towards the crest.
        const scar = Math.max(0, Math.cos(3 * a + fracture)) ** 6;
        const dent = r > 0 && r < 5 ? 0.012 * Math.sin(r * 1.7) + 0.035 * chips[s % spokes]! - scar * shelf * (r === 2 ? 1 : 0.45) : 0;
        const taper = r > 1 ? 1 - profile * 0.09 * rise : 1;
        const k = outline(a) * (reach * taper + dent), x = Math.cos(a) * k, z = Math.sin(a) * k;
        add(x, z, rise < 0 ? -2 : top(x, z) * rise * b.height, (s / spokes) * Math.PI * 0.5 * (b.width + b.depth));
        if (!r || !s) continue;
        const i = first + r * (spokes + 1) + s;
        index.push(i - spokes - 2, i - 1, i, i, i - spokes - 1, i - spokes - 2);
      }
    });
    add(0, 0, top(0, 0) * b.height, 0);
    const centre = positions.length / 3 - 1, ring = first + (rings.length - 1) * (spokes + 1);
    for (let s = 0; s < spokes; s++) index.push(ring + s, centre, ring + s + 1);
  }
  const geometry = geometryOf(positions, index);
  geometry.setAttribute('aLocal', new BufferAttribute(new Float32Array(local), 3));
  geometry.computeVertexNormals();
  // The perimeter duplicates its first vertex for the local coordinates. Weld
  // the normals across that seam without changing triangle or vertex counts.
  const normal = geometry.getAttribute('normal'), average = new Vector3();
  const verticesPerBerg = rings.length * (spokes + 1) + 1;
  for (let b = 0; b < bergs.length; b++) for (let r = 0; r < rings.length; r++) {
    const first = b * verticesPerBerg + r * (spokes + 1), last = first + spokes;
    average.set(normal.getX(first) + normal.getX(last), normal.getY(first) + normal.getY(last), normal.getZ(first) + normal.getZ(last)).normalize();
    normal.setXYZ(first, average.x, average.y, average.z);
    normal.setXYZ(last, average.x, average.y, average.z);
  }
  return geometry;
}

function farBergs(bergs: readonly FarBerg[]): Mesh {
  return new Mesh(farBergGeometry(bergs), new ShaderMaterial({ vertexShader: bergVertex, fragmentShader: bergFragment, uniforms: shared }));
}
const smoothRise = (u: number) => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t); };

const slushFragment = /* glsl */ `
${SKY_GLSL}
${NOISE_GLSL}
uniform float uTime;
varying vec3 vWorld;
varying float vOut;
void main() {
  vec2 p = vWorld.xz;
  float wash = 0.10 * sin(uTime * 0.9 + p.x * 0.35 + p.y * 0.27), out1 = vOut + wash;
  float pattern = 0.5 * noise(p * 0.9 + uTime * 0.03) + 0.3 * noise(p * 2.3 - uTime * 0.05) + 0.2 * noise(p * 5.1);
  float edge = noise(p * 0.22) * 0.5 + 0.25;
  float foam = smoothstep(0.30, 0.62, pattern + 0.55 - out1 / edge) * smoothstep(0.0, 0.06, 1.0 - vOut);
  // Ice below the surface colours the water next to it.
  float glow = 0.55 * pow(1.0 - vOut, 2.0);
  float distance = length(cameraPosition - vWorld), haze = 1.0 - exp(-pow(distance / 230.0, 1.6));
  vec3 color = mix(vec3(0.05, 0.30, 0.36), vec3(0.78, 0.86, 0.90), foam);
  color = mix(color, skyColor(normalize(vec3(vWorld.x - cameraPosition.x, 0.012 * distance, vWorld.z - cameraPosition.z))), haze);
  gl_FragColor = vec4(color, max(foam * 0.85, glow));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Just above flat water; the iceberg models end at their waterline, slightly sunk. */
const WATER = 0.05;

/** Foam and slush around the larger icebergs. The outline is measured on the model, so it fits any of them. */
function slush(icebergs: readonly Object3D[]): Mesh<BufferGeometry, ShaderMaterial> {
  const positions: number[] = [], out: number[] = [], index: number[] = [], spokes = 72, point = new Vector3();
  for (const berg of icebergs) {
    berg.updateMatrixWorld(true);
    const reach = new Float32Array(spokes), { x, z } = berg.position;
    berg.traverse((o) => {
      const { geometry } = o as Partial<Mesh>, position = geometry?.getAttribute('position');
      if (!geometry || !position) return;
      const corners = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position as BufferAttribute, i).applyMatrix4(o.matrixWorld));
      const count = geometry.index?.count ?? position.count, at = (i: number) => corners[geometry.index ? geometry.index.getX(i) : i]!;
      for (let i = 0; i < count; i += 3) {
        // Where this triangle cuts the water.
        const cut: Vector3[] = [];
        for (const [p, q] of [[at(i), at(i + 1)], [at(i + 1), at(i + 2)], [at(i + 2), at(i)]] as const)
          if (p.y > WATER !== q.y > WATER) cut.push(new Vector3().lerpVectors(p, q, (WATER - p.y) / (q.y - p.y)));
        if (cut.length < 2) continue;
        const steps = Math.ceil(cut[0]!.distanceTo(cut[1]!) / 0.3);
        for (let n = 0; n <= steps; n++) {
          point.lerpVectors(cut[0]!, cut[1]!, n / (steps || 1));
          const s = Math.floor(((Math.atan2(point.z - z, point.x - x) / (2 * Math.PI) + 1) % 1) * spokes) % spokes;
          reach[s] = Math.max(reach[s]!, Math.hypot(point.x - x, point.z - z));
        }
      }
    });
    if (reach.some((r) => !r)) continue;
    const first = positions.length / 3;
    for (let s = 0; s < spokes; s++) {
      const a = ((s + 0.5) / spokes) * 2 * Math.PI, smooth = (reach[(s + spokes - 1) % spokes]! + 2 * reach[s]! + reach[(s + 1) % spokes]!) / 4;
      for (const [add, value] of [[-1.2, 0], [0.1, 0], [3, 1]] as const) { positions.push(x + Math.cos(a) * (smooth + add), 0.03, z + Math.sin(a) * (smooth + add)); out.push(value); }
      const i = first + s * 3, next = first + ((s + 1) % spokes) * 3;
      for (const r of [0, 1]) index.push(i + r, next + r, i + r + 1, i + r + 1, next + r, next + r + 1);
    }
  }
  const geometry = geometryOf(positions, index);
  geometry.setAttribute('aOut', new BufferAttribute(new Float32Array(out), 1));
  const mesh = new Mesh(geometry, new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute float aOut;
varying vec3 vWorld;
varying float vOut;
void main() { vWorld = position; vOut = aOut; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: slushFragment, transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uTime: { value: 0 } },
  }));
  // On top of the water.
  mesh.renderOrder = 1;
  return mesh;
}

const CLOTH = { across: 14, down: 4, length: 0.95, height: 0.5, top: 2.32 };

/** A bamboo pole and a worn expedition pennant: orange with a dark band, unlike any of the landing colours. */
function pennant(): { mesh: Mesh<BufferGeometry>; rest: Float32Array } {
  const positions: number[] = [], colors: number[] = [], index: number[] = [], tint = new Color(), { across, down, length, height, top } = CLOTH;
  for (let i = 0; i <= across; i++) for (let j = 0; j <= down; j++) {
    const u = i / across, v = j / down;
    // Tapers towards a shallow swallowtail.
    positions.push(0.02 + length * u * (1 - 0.16 * u ** 8 * (1 - Math.abs(2 * v - 1))), top - height * lerp(v, 0.5 + (v - 0.5) * 0.55, u), 0);
    tint.set(u < 0.24 ? 0x16283a : 0xd4560f).multiplyScalar(1 - 0.12 * ((i + j) % 2)).toArray(colors, colors.length);
    if (i && j) { const n = i * (down + 1) + j; index.push(n - down - 2, n - down - 1, n, n, n - 1, n - down - 2); }
  }
  const cloth = positions.length / 3, sides = 7;
  for (const [y, radius] of [[-0.25, 0.026], [1.1, 0.023], [2.45, 0.016]] as const) for (let s = 0; s < sides; s++) {
    const a = (s / sides) * 2 * Math.PI, n = positions.length / 3, next = n - s + ((s + 1) % sides);
    positions.push(Math.cos(a) * radius + 0.012 * y * y, y, Math.sin(a) * radius);
    tint.set(0x6b5236).toArray(colors, colors.length);
    if (y > 0) index.push(n - sides, n, next - sides, next - sides, n, next);
  }
  // The cloth hangs from the pole, which bends a little.
  for (let n = 0; n < cloth; n++) positions[n * 3]! += 0.012 * positions[n * 3 + 1]! ** 2;
  const geometry = geometryOf(positions, index, colors);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide }));
  mesh.rotation.z = 0.03;
  return { mesh, rest: new Float32Array(positions) };
}

/** Waves run along the cloth and grow towards its free end; gusts lift and drop it. */
function wave({ mesh, rest }: { mesh: Mesh<BufferGeometry>; rest: Float32Array }, time: number) {
  const position = mesh.geometry.getAttribute('position') as BufferAttribute, gust = 0.75 + 0.25 * Math.sin(time * 0.7) * Math.sin(time * 0.31 + 1);
  for (let n = 0; n < (CLOTH.across + 1) * (CLOTH.down + 1); n++) {
    const u = Math.floor(n / (CLOTH.down + 1)) / CLOTH.across, y = rest[n * 3 + 1]!, sag = (1 - gust) * 0.5 * u * u;
    const flutter = u * (0.11 * Math.sin(u * 7.5 - time * 5.2 + y * 1.6) + 0.045 * Math.sin(u * 14 - time * 8.3 - y * 4));
    position.setXYZ(n, rest[n * 3]! - sag * 0.3 - Math.abs(flutter) * 0.15, y - sag, flutter);
  }
  position.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}
