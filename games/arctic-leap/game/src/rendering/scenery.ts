import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, Object3D, ShaderMaterial, Vector3, type PerspectiveCamera,
} from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { Course } from '../simulation/course';
import { clamp, createRandom, lerp, type Vec3 } from '../simulation/math';
import { FLOE_SHAPES } from '../simulation/shapes';
import { placePack } from '../world/pack';
import { decorate, type FarBerg } from '../world/decoration';
import { airAt, BERG_AIR } from './film';
import { createPanorama } from './panorama';
import { createBackdrop, type Backdrop } from './backdrop';
import type { NodeScene } from './node-scene';
import { PackIce } from './pack-ice';
import { brokenIce, iceVariant, ICE_VARIANTS } from './brash-ice';
import type { Quality, QualityName } from './quality';
import { DAYLIGHT, dimmed, type LightProfile } from './light';
import { skyGlsl } from './sky';

/** Quality changes how much is drawn, never where: each level shows the first part of the same lists. */
export const SCENERY: Record<QualityName, { ice: number; pack: number; farBergs: number; columns: number }> = {
  low: { ice: 0.35, pack: 0.35, farBergs: 7, columns: 4096 },
  medium: { ice: 0.65, pack: 0.6, farBergs: 10, columns: 4096 },
  high: { ice: 1, pack: 1, farBergs: 13, columns: 8192 },
};

const NOISE_GLSL = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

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
  /** Moves the sea smoke in front of the land. */
  private readonly smoke?: (time: number) => void;
  private readonly ice: ReturnType<typeof brokenIce>[];
  /** Floes out of the player's reach, all around the course. */
  readonly pack: PackIce;
  private readonly slush: ReturnType<typeof slush>;
  private readonly cloth: { mesh: Mesh<BufferGeometry>; rest: Float32Array };
  private readonly nodeCull?: InstanceType<NodeScene['SceneryCullCamera']>;

  /** Explicit opt-in; callers must use WebGPURenderer, including its WebGL backend. */
  constructor(course: Course, quality: Quality, assets: AssetLibrary, light: LightProfile = DAYLIGHT, nodes?: NodeScene, backdrop?: Backdrop | null) {
    const plan = decorate(course), level = SCENERY[quality.name];
    if (nodes) this.nodeCull = new nodes.SceneryCullCamera();
    const land = backdrop ? createBackdrop(backdrop, light) : createPanorama(plan.horizon, level.columns, light);
    this.land = land;
    if (nodes) {
      const original = land.material;
      if (backdrop) {
        const fjord = nodes.createFjordNodeMaterial(original, light);
        this.land.material = fjord.material;
        this.smoke = fjord.setTime;
      } else this.land.material = nodes.createPanoramaNodeMaterial(original);
      original.dispose(); // Texture stays attached to the new material.
    }
    this.icebergs = plan.nearBergs.map((b) => {
      const berg = assets.create('iceberg');
      berg.position.set(b.x, -0.3, b.z);
      berg.rotation.y = b.yaw;
      berg.scale.set(...b.scale);
      return berg;
    });
    this.slush = slush(this.icebergs, light, nodes);
    const pieces = plan.ice.slice(0, Math.round(plan.ice.length * level.ice));
    this.ice = Array.from({ length: ICE_VARIANTS }, (_, variant) => pieces.filter((p) => iceVariant(p) === variant))
      .flatMap((batch, variant) => batch.length ? [brokenIce(variant, batch, nodes ? nodes.brashNodeResources(variant) : undefined)] : []);
    const pack = placePack(course, plan.nearBergs);
    this.pack = new PackIce(pack.slice(0, Math.round(pack.length * level.pack)));
    if (nodes) nodes.usePackNodeMaterial(this.pack);
    this.flag = new Group();
    this.cloth = pennant(light);
    this.flag.position.set(plan.flag.x, FLOE_SHAPES[course.floes.at(-1)!.model].top, plan.flag.z);
    this.flag.add(this.cloth.mesh);
    this.unreflected = [this.slush.mesh, this.pack.group, ...this.ice.map((i) => i.mesh)];
    this.group.add(this.land, farBergs(byLooks(plan.farBergs).slice(0, level.farBergs), light, quality.name, nodes), ...this.icebergs, ...this.unreflected);
  }

  /** `time` is game time, so the scenery stands still while the game is paused. */
  update(time: number, bear: Vec3, camera?: PerspectiveCamera) {
    this.land.position.x = bear.x;
    this.land.position.z = bear.z;
    this.slush.setTime(time);
    this.smoke?.(time);
    // Existing CPU compactors consume a WebGL clip-space projection. Adapt
    // only the diagnostic/culling camera, never the actual renderer camera.
    const cull = camera && this.nodeCull ? this.nodeCull.view(camera) : camera;
    for (const batch of this.ice) batch.update(time, cull);
    if (this.nodeCull && cull) this.pack.look(cull);
    wave(this.cloth, time);
  }

  /** Geometry, materials and textures are released with the scene. */
  dispose() { for (const { mesh } of this.ice) mesh.dispose(); this.pack.dispose(); }
}

function geometryOf(positions: number[], index: number[], colors?: number[]): BufferGeometry {
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)).setIndex(index);
  if (colors) geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  return geometry;
}

const bergVertex = /* glsl */ `
attribute vec4 aLocal;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vLocal;
void main() {
  vWorld = position;
  vNormal = normal;
  vLocal = aLocal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
/** `vLocal` holds metres along the outline, metres above the water, a number that differs per iceberg and the share of its height. */
const bergFragment = (light: LightProfile) => /* glsl */ `
${skyGlsl(light)}
${NOISE_GLSL}
uniform vec3 uSunColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vLocal;
/** Ice breaks off in upright slabs: a lean for the slab at this place, and how close its edge is. */
vec2 slab(float along, float id) {
  float cell = floor(along), at = along - cell, left = 0.35 * hash(vec2(cell, id)), right = 1.0 + 0.35 * hash(vec2(cell + 1.0, id));
  if (at < left) { cell -= 1.0; right = left; left = 0.35 * hash(vec2(cell, id)) - 1.0; }
  return vec2(hash(vec2(cell, id + 7.0)) * 2.0 - 1.0, min(at - left, right - at));
}
void main() {
  vec3 view = vWorld - cameraPosition, smoothed = normalize(vNormal), flat_ = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(flat_, smoothed) < 0.0) flat_ = -flat_;
  // A ledge is level although the corners around it are not.
  float distance = length(view), wall = 1.0 - smoothstep(0.35, 0.8, mix(smoothed.y, flat_.y, 0.6)), id = floor(vLocal.z * 100.0 + 0.5) * 0.37;
  // Walls are broken faces, tops are rounded snow.
  vec3 n = normalize(mix(smoothed, flat_, 0.85 * wall)), facet = n;
  // Detail smaller than a pixel would shimmer.
  float pixel = length(fwidth(vWorld)), fine = 1.0 - smoothstep(0.15, 0.7, pixel), middle = 1.0 - smoothstep(0.6, 2.2, pixel);
  // Cracks wander a little on their way down.
  // Measured across the world and not along the outline, so no seam closes the circle.
  float along = dot(vWorld.xz, abs(smoothed.x) > abs(smoothed.z) ? vec2(0.35, 0.94) : vec2(0.94, 0.35));
  vec2 q = vec2(along + 3.0 * noise(vec2(along * 0.10, vLocal.y * 0.16 + id)) + 0.5 * noise(vec2(along * 0.5 + id, vLocal.y * 0.8)), vLocal.y);
  // Slabs have broken off at different heights: here a face is sharp, there it is worn smooth.
  float broken = smoothstep(0.30, 0.68, noise(vec2(along * 0.09 + id * 3.0, vLocal.y * 0.17 + id)));
  vec2 big = slab(q.x / 6.5, id), small = slab(q.x / 1.9, id + 3.0);
  float crack = mix(0.25, 1.0, broken) * max((1.0 - smoothstep(0.0, 0.05, big.y)) * middle, 0.6 * (1.0 - smoothstep(0.0, 0.10, small.y)) * fine) * wall;
  vec3 side = normalize(vec3(n.z, 0.0, -n.x) + 1e-4);
  n = normalize(n + wall * side * mix(0.25, 1.0, broken) * (0.70 * big.x * middle + 0.35 * small.x * fine));
  vec2 p = vWorld.xz * 0.35;
  float drift = noise(p), rough = 0.6 * noise(q * vec2(0.5, 0.8) + id) + 0.4 * noise(q * vec2(1.7, 2.3) + id);
  n = normalize(n - (1.0 - wall) * 0.5 * vec3(noise(p + vec2(0.3, 0.0)) - drift, 0.0, noise(p + vec2(0.0, 0.3)) - drift));
  // Years of snow lie on the wall as faint level bands, and the newest layer is a white cap with a ragged lower edge.
  float layers = noise(vec2(q.x * 0.03 + id, q.y * 1.1)) - 0.5, cap = smoothstep(0.80, 0.90, vLocal.w + 0.10 * (noise(vec2(q.x * 0.35, id)) - 0.5) + 0.05 * small.x);
  // Neither a leaning slab nor a narrow corner catches the sun on a side of the iceberg that is turned away from it: the wall around it is in the way.
  float sun = max(dot(n, SUN), 0.0) * smoothstep(-0.05, 0.20, dot(facet, SUN)) * mix(1.0, smoothstep(0.10, 0.40, dot(smoothed.xz, SUN.xz)), wall), bare = wall * (1.0 - 0.85 * cap);
  vec3 snow = vec3(0.86, 0.90, 0.94), ice = mix(vec3(0.24, 0.52, 0.76), vec3(0.70, 0.84, 0.93), clamp(0.12 + 0.7 * rough + 0.7 * layers + 0.16 * big.x * broken, 0.0, 1.0));
  // Faint compressed ice strata and scoured shoulders supplement the existing cap and slabs.
  float strata = 0.5 + 0.5 * sin(q.y * 1.65 + rough * 4.0 + layers * 0.65);
  ice *= 1.0 - 0.13 * smoothstep(0.65, 0.95, strata) * fine;
  float exposed = clamp(bare + 0.20 * (1.0 - wall) * smoothstep(0.55, 0.8, drift), 0.0, 1.0);
  vec3 body = mix(snow, ice, exposed);
  // Light from the sky is weaker on faces turned away from the sun, in the notch at the foot and beside a crack, so shaded walls keep their shape.
  float turned = 0.80 + 0.36 * dot(n.xz, SUN.xz) + 0.32 * dot(n.xz, vec2(-SUN.z, SUN.x)), open = mix(1.0, (0.55 + 0.45 * smoothstep(-0.05, 0.30, vLocal.w)) * (1.0 - 0.30 * (1.0 - smoothstep(0.0, 0.22, big.y)) * middle * mix(0.25, 1.0, broken)), wall);
  vec3 color = body * open * (uSunColor * sun + vec3(0.24, 0.38, 0.58)${dimmed(light)} * (0.65 + 0.35 * n.y) * mix(0.8, 1.0, rough) * turned * mix(vec3(1.0), vec3(0.72, 1.0, 1.18), exposed));
  // Cracks, veins and wet ice take a share of the light on the wall, so they stay darker than the wall in the shade and at night too.
  color *= mix(vec3(1.0), vec3(0.22, 0.48, 0.66), 0.75 * crack);
  // Old meltwater has frozen into a few clear blue veins, which run down the wall.
  float vein = abs(noise(vec2(q.x * 0.07 + vLocal.y * 0.03, vLocal.y * 0.012) + id * 5.0) - 0.5);
  color *= mix(vec3(1.0), vec3(0.35, 0.72, 0.95), 0.5 * wall * (1.0 - smoothstep(0.004, 0.022, vein)) * middle);
  // Washed smooth and wet by the sea.
  float wet = 1.0 - smoothstep(0.3, 0.9 + 0.9 * rough, vWorld.y);
  color *= mix(vec3(1.0), vec3(0.28, 0.58, 0.68), wet * 0.75);
  // Thinner air than over the water: the painted land behind keeps more of its contrast, and an iceberg must not look farther away than the land.
  float haze = ${airAt(`(distance * ${BERG_AIR.toFixed(2)})`)};
  haze = mix(haze, 1.0, 0.20 * exp(-max(vWorld.y, 0.0) * 0.5) * smoothstep(120.0, 400.0, distance));
  color = mix(color, skyColor(normalize(vec3(view.x, 0.012 * distance, view.z))), haze);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The ones that take up most of the view first, so that a lower graphics level never loses the largest. */
export const byLooks = (bergs: readonly FarBerg[]) => [...bergs].sort((a, b) => (b.width * b.height) / (b.x ** 2 + b.z ** 2) - (a.width * a.height) / (a.x ** 2 + a.z ** 2));

/** Icebergs too far away to need a model. Each has its own mesh, so those out of view are not drawn. */
function farBergs(bergs: readonly FarBerg[], light: LightProfile, quality: QualityName, nodes?: NodeScene): Group {
  const group = new Group(), material = nodes ? nodes.createFarBergNodeMaterial(quality, light) : new ShaderMaterial({ vertexShader: bergVertex, fragmentShader: bergFragment(light), uniforms: { uSunColor: { value: light.sun.color } } });
  for (const b of bergs) group.add(new Mesh(farBergGeometry([b]), material));
  return group;
}

/** Corners around a far iceberg and rings from its foot to its top; one more corner closes each ring and one is the middle of the top. */
export const FAR_BERG = { spokes: 90, rings: 10 } as const;

/** Four families of outline, and no two alike. Only drawn: no rule of the game reads these shapes. */
export function farBergGeometry(bergs: readonly FarBerg[]): BufferGeometry {
  const positions: number[] = [], local: number[] = [], index: number[] = [], { spokes } = FAR_BERG;
  for (const b of bergs) {
    const random = createRandom(b.seed), between = (lo: number, hi: number) => lo + (hi - lo) * random(), first = positions.length / 3;
    const table = b.kind === 'table', waves = Array.from({ length: 6 }, (_, i) => [i + 2, (0.13 / (i + 1.5)) * (0.4 + random()), random() * 7] as const);
    // Tabular ice breaks from a shelf with relatively straight faces and rounded corners;
    // weathered and overturned bergs retain a rounder, irregular footprint.
    const outline = (angle: number) => {
      const exponent = table ? 3.4 : 2;
      const shape = (Math.abs(Math.cos(angle)) ** exponent + Math.abs(Math.sin(angle)) ** exponent) ** (-1 / exponent);
      return shape * (1 + waves.reduce((sum, [n, h, p]) => sum + h * Math.sin(n * angle + p), 0));
    };
    // The wall is a row of blocks that broke off apart from each other. Each stands forward or back and leans in its own way.
    // Many have lost their top, which leaves a floor 'floor' wide with a short cliff behind it.
    // Its ledge lies at 'step' of the height, with the wall above it further in by 'back'.
    interface Block { readonly out: number; readonly drop: number; readonly lean: number; readonly step: number; readonly back: number; readonly floor: number }
    const block = (): Block => ({ out: between(-0.05, 0.05), drop: random() < (table ? 0.35 : 0.5) ? between(0.1, table ? 0.26 : 0.32) : between(0, 0.04), lean: between(0.4, 1.5), step: between(0.25, 0.75), back: random() < 0.25 ? between(0.05, 0.12) : 0, floor: between(0.08, 0.28) });
    const blocks: Block[] = [];
    while (blocks.length < spokes) { const one = block(), wide = 3 + Math.floor(random() * 8); for (let i = 0; i < wide; i++) blocks.push(one); }
    // Where a large piece fell, a low shelf is left in front of a wall further in. A gully between two blocks is two corners wide.
    for (let n = 2; n > 0; n--) {
      const from = Math.floor(random() * spokes), wide = 6 + Math.floor(random() * 7), fallen: Block = { out: 0.02, drop: between(0, 0.2), lean: 0.5, floor: 0.1, step: between(0.2, 0.5), back: between(0.14, 0.26) };
      for (let i = 0; i < wide; i++) blocks[(from + i) % spokes] = fallen;
    }
    for (let n = 5; n > 0; n--) { const at = Math.floor(random() * spokes); const gully = { ...blocks[at]!, out: blocks[at]!.out - between(0.06, 0.13), drop: blocks[at]!.drop + between(0.12, 0.3), back: 0, floor: between(0.1, 0.2) }; blocks[at] = blocks[(at + 1) % spokes] = gully; }
    // Within a block the wall still turns a little, or a wide one would be a smooth curve.
    const facets: number[] = [];
    while (facets.length < spokes) { const turn = between(-0.026, 0.026), wide = 2 + Math.floor(random() * 3); for (let i = 0; i < wide; i++) facets.push(turn); }
    const peaks = Array.from({ length: b.kind === 'peaks' ? 5 : 2 }, (_, i) => ({ x: between(-0.6, 0.6), z: between(-0.45, 0.45), high: i ? between(0.45, 0.85) : 1, wide: between(0.17, 0.38) }));
    // Along a fault the ice on one side has sunk, which leaves a terrace across the whole top.
    const faults = Array.from({ length: table ? 2 : 3 }, () => { const angle = between(0, 2 * Math.PI); return { x: Math.cos(angle), z: Math.sin(angle), at: between(0, 0.6), drop: between(0.08, table ? 0.2 : 0.22) }; });
    const lean = between(-0.16, 0.16), bumps = [random() * 7, random() * 7, random() * 7] as const;
    const taper = { table: 0.02, dome: 0.18, wedge: 0.11, peaks: 0.22 }[b.kind], cant = between(-0.065, 0.065), cantZ = between(-0.065, 0.065);
    /** Share of the full height, over a disc of radius 1. */
    const top = (x: number, z: number) => {
      const rough = 0.04 * Math.sin(5.1 * x + bumps[0]) * Math.sin(4.3 * z + bumps[1]) + 0.03 * Math.sin(11 * x + 7 * z + bumps[2]);
      const peak = peaks.reduce((most, p) => Math.max(most, p.high * Math.exp(-(((x - p.x) / p.wide) ** 2 + ((z - p.z) / (p.wide * 1.4)) ** 2))), 0);
      const sunk = faults.reduce((sum, p) => sum + p.drop * smoothRise((p.x * x + p.z * z - p.at) / 0.05), 0);
      const whole = table ? 0.96 + lean * x + rough
        : b.kind === 'peaks' ? 0.30 + 0.72 * peak + rough * 1.6
        : b.kind === 'wedge' ? 0.30 + 0.72 * smoothRise((x + 0.8) / 1.5) + rough * 1.2
        : 0.64 + 0.26 * Math.sqrt(Math.max(0, 1 - (x * x + z * z) * 0.95)) + 0.16 * peak + lean * x + rough;
      return Math.max(0.16, whole - sunk);
    };
    const cos = Math.cos(b.yaw), sin = Math.sin(b.yaw), add = (x: number, z: number, y: number, along: number, crown: number) => {
      const px = (x * b.width) / 2, pz = (z * b.depth) / 2;
      positions.push(b.x + px * cos + pz * sin, y, b.z - px * sin + pz * cos);
      local.push(along, y, (b.seed % 1000) / 100, y / Math.max(1, crown * b.height));
    };
    /** Reach and share of the height of each ring: foot, undercut by the sea, lip above it, both sides of the ledge, upper wall, broken edge, both ends of the floor behind it and the top. */
    const ring = (r: number, { step, back, floor }: Block): readonly [reach: number, rise: number] => r === 0 ? [1.03, -0.1] : r === 1 ? [0.96, 0.04] : r === 2 ? [1.01, 0.12]
      : r === 3 ? [0.995, step] : r === 4 ? [0.99 - back, step + 0.03] : r === 5 ? [0.98 - back, 0.93] : r === 6 ? [0.95 - back, 1] : r === 7 ? [0.95 - back - floor, 1] : r === 8 ? [0.92 - back - floor, 1] : [0.32, 1];
    for (let r = 0; r < FAR_BERG.rings; r++) for (let s = 0; s <= spokes; s++) {
      const angle = ((s % spokes) / spokes) * 2 * Math.PI, one = blocks[s % spokes]!, [reach, rise] = ring(r, one);
      const wall = r > 0 && r < 7, k = outline(angle) * (reach * (r > 1 ? 1 - taper * one.lean * rise : 1) + (wall ? (one.out + facets[s % spokes]!) * (r < 3 ? 0.5 : 1) : 0)), x = Math.cos(angle) * k, z = Math.sin(angle) * k;
      const crown = Math.max(0.14, top(x, z) - one.drop * (r < 8 ? 1 : 0)), y = rise < 0 ? -2 : crown * rise * b.height;
      // Asymmetric lean above the wave-cut notch, continuous with the crown.
      const tilt = Math.max(0, rise) ** 2;
      add(x + cant * tilt, z + cantZ * tilt, y, (s / spokes) * Math.PI * 0.5 * (b.width + b.depth), crown);
      if (!r || !s) continue;
      const i = first + r * (spokes + 1) + s;
      index.push(i - spokes - 2, i - 1, i, i, i - spokes - 1, i - spokes - 2);
    }
    const crown = top(0, 0);
    add(cant, cantZ, crown * b.height, 0, crown);
    // However much broke off, the highest point keeps the height that was planned for this place.
    let highest = 0;
    for (let i = first; i < positions.length / 3; i++) highest = Math.max(highest, positions[i * 3 + 1]!);
    const grow = ({ table: 0.95, dome: 1.02, wedge: 0.97, peaks: 1 }[b.kind] * b.height) / highest;
    for (let i = first; i < positions.length / 3; i++) if (positions[i * 3 + 1]! > 0) { positions[i * 3 + 1]! *= grow; local[i * 4 + 1]! *= grow; }
    const centre = positions.length / 3 - 1, last = first + (FAR_BERG.rings - 1) * (spokes + 1);
    for (let s = 0; s < spokes; s++) index.push(last + s, centre, last + s + 1);
  }
  const geometry = geometryOf(positions, index);
  geometry.setAttribute('aLocal', new BufferAttribute(new Float32Array(local), 4));
  geometry.computeVertexNormals();
  // The first and the last corner of a ring are the same place, so they share a normal.
  const normal = geometry.getAttribute('normal'), sum = new Vector3(), other = new Vector3(), each = FAR_BERG.rings * (spokes + 1) + 1;
  for (let berg = 0; berg < bergs.length; berg++) for (let r = 0; r < FAR_BERG.rings; r++) {
    const first = berg * each + r * (spokes + 1);
    sum.fromBufferAttribute(normal, first).add(other.fromBufferAttribute(normal, first + spokes)).normalize();
    for (const i of [first, first + spokes]) normal.setXYZ(i, sum.x, sum.y, sum.z);
  }
  return geometry;
}
const smoothRise = (u: number) => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t); };

const slushFragment = (light: LightProfile) => /* glsl */ `
${skyGlsl(light)}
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
  vec3 color = mix(vec3(0.05, 0.30, 0.36), vec3(0.78, 0.86, 0.90), foam)${dimmed(light)};
  color = mix(color, skyColor(normalize(vec3(vWorld.x - cameraPosition.x, 0.012 * distance, vWorld.z - cameraPosition.z))), haze);
  gl_FragColor = vec4(color, max(foam * 0.85, glow));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Just above flat water; the iceberg models end at their waterline, slightly sunk. */
const WATER = 0.05;

/** Foam and slush around the larger icebergs. The outline is measured on the model, so it fits any of them. */
function slush(icebergs: readonly Object3D[], light: LightProfile, nodes?: NodeScene) {
  const positions: number[] = [], out: number[] = [], index: number[] = [], spokes = 72, point = new Vector3(), wide = nodes?.BERG_FOOT ?? 3;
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
      for (const [add, value] of [[-1.2, 0], [0.1, 0], [wide, 1]] as const) { positions.push(x + Math.cos(a) * (smooth + add), 0.03, z + Math.sin(a) * (smooth + add)); out.push(value); }
      const i = first + s * 3, next = first + ((s + 1) % spokes) * 3;
      for (const r of [0, 1]) index.push(i + r, next + r, i + r + 1, i + r + 1, next + r, next + r + 1);
    }
  }
  const geometry = geometryOf(positions, index);
  geometry.setAttribute('aOut', new BufferAttribute(new Float32Array(out), 1));
  if (nodes) {
    const { material, setTime } = nodes.createSlushNodeMaterial(light);
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 1;
    return { mesh, setTime };
  }
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
attribute float aOut;
varying vec3 vWorld;
varying float vOut;
void main() { vWorld = position; vOut = aOut; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: slushFragment(light), transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uTime: { value: 0 } },
  });
  const mesh = new Mesh(geometry, material);
  // On top of the water.
  mesh.renderOrder = 1;
  return { mesh, setTime(time: number) { material.uniforms.uTime!.value = time; } };
}

const CLOTH = { across: 14, down: 4, length: 0.95, height: 0.5, top: 2.32 };

/** A bamboo pole and a worn expedition pennant: orange with a dark band, unlike any of the landing colours. */
function pennant(light: LightProfile): { mesh: Mesh<BufferGeometry>; rest: Float32Array } {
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
  // Moonlight has no red, so by night the finish shines a little by itself, like cloth with reflecting thread.
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide, ...(light.night ? { emissive: 0xd4560f, emissiveIntensity: 1.25 } : {}) }));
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
