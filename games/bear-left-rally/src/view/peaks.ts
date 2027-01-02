/** The real mountains around a stage, from the same survey as its land, with the rock and the snow that the engine lays on its own mountains. */
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RGBAFormat, type Vector3 } from 'three';
import { cameraPosition, mix, output, positionWorld, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { hazed } from '../../../../arctic-engine/client/finish.ts';
import type { SnowLand } from '../../../../arctic-engine/land/snow-land.ts';
import { shownOf } from '../../../../arctic-engine/picture/film.ts';
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import { mountainLook, mountainSurface } from '../../../../arctic-engine/land/mountain.ts';
import { smoothly, straight, type Grid } from '../sim/survey.ts';

/** Points of the picture to each side, and metres the land must rise for each metre before it is bare. */
const SIZE = 1024, STEEP = 0.95;
/** How much larger than those of the engine they are drawn, and the lighter of their two kinds of rock. */ const GRAIN = 1.9, PALE = vec3(0.13, 0.126, 0.12);
/** How thick the air over them is. */ export const AIR = 0.13;
interface Hole { readonly x: number; readonly z: number; readonly w: number; readonly h: number }
/** Early summer: up to which height heath grows, and how much old snow lies at a place of the stage itself, so that both agree where they meet. */
export interface Thawed { readonly top: number; readonly at: (x: number, z: number) => number }
/** Which way the ground faces, where snow lies, and how light the rock is. Gullies and ledges finer than the survey are invented. `line`: up to that height bare woods stand on the slopes, dark between patches of snow. */
function picture(all: Grid, line = -Infinity, { bare: BARE = STEEP, thawed, hole, like = all, wet }: { bare?: number | undefined; thawed?: Thawed | undefined; hole?: Hole | undefined; /** What is invented goes on from the picture of these mountains, in which this land lies. */ like?: Grid | undefined; /** Where falling water keeps the rock dark and free of snow, 0 to 1. */ wet?: ((x: number, z: number) => number) | undefined } = {}) {
  const long = (all.width - 1) * all.step, deep = (all.height - 1) * all.step, dx = long / (SIZE - 1), dz = deep / (SIZE - 1), ox = all.x - like.x, oz = all.z - like.z, per = ((SIZE - 1) / ((like.width - 1) * like.step)) * 0.05, pez = ((SIZE - 1) / ((like.height - 1) * like.step)) * 0.05, high = new Float32Array(SIZE * SIZE), data = new Uint8Array(SIZE * SIZE * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let j = 0, n = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, n++) high[n] = smoothly(all, all.x + i * dx, all.z + j * dz);
  const steep = (i: number, j: number, h: Float32Array) => { const at = (a: number, b: number) => h[Math.max(0, Math.min(SIZE - 1, b)) * SIZE + Math.max(0, Math.min(SIZE - 1, a))]!; return [(at(i + 1, j) - at(i - 1, j)) / (2 * dx), (at(i, j + 1) - at(i, j - 1)) / (2 * dz)] as const; }, fine = new Float32Array(SIZE * SIZE);
  for (let j = 0, n = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, n++) { const [a, b] = steep(i, j, high), s = Math.min(1.4, Math.hypot(a, b)), x = ox + i * dx, z = oz + j * dz, rib = Math.abs(rolling(x * 0.021, z * 0.021, 61) - 0.5) * 2; fine[n] = high[n]! + s * s * ((rib - 0.3) * 20 + (rolling(x * 0.06, z * 0.06, 62) - 0.5) * 9); }
  /** What snow is left in early summer: nearly none below, in patches where the land is hollow, and above some hundred metres more the fields that never melt. */
  const left = (x: number, z: number, h: number, s: number, n: number): number => { const i = n % SIZE, j = (n - i) / SIZE, r = 9, at = (a: number, b: number) => high[Math.max(0, Math.min(SIZE - 1, j + b)) * SIZE + Math.max(0, Math.min(SIZE - 1, i + a))]!, hollow = Math.max(-0.16, Math.min(0.2, ((at(r, 0) + at(-r, 0) + at(0, r) + at(0, -r)) / 4 - h) * 0.012)); return Math.max(0, Math.min(1, 0.5 + 2.2 * (rolling(x * 0.006 + 3, z * 0.0095, 84) * 0.5 + rolling(x * 0.021, z * 0.03, 85) * 0.33 + rolling(x * 0.07, z * 0.07, 86) * 0.12 + hollow + 0.42 * smooth(thawed!.top - 190, thawed!.top + 490, h) - 0.34 * smooth(0.55, 1, s) - 0.6))); };
  for (let j = 0, n = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, n++) { const [a, b] = steep(i, j, fine), s = Math.hypot(a, b), l = Math.hypot(1, s), h = high[n]!, x = ox + i * dx, z = oz + j * dz, wood = h > line + 90 || h < 1 ? 0 : smooth(line + 90, line - 110, h + 120 * (rolling(x * 0.006, z * 0.006, 64) - 0.5)) * smooth(0.14, 0.3, s) * smooth(0.25, 0.42, rolling(x * 0.0045, z * 0.0045, 65)), soaked = wet?.(like.x + x, like.z + z) ?? 0, snow = thawed === undefined ? 0.5 + (BARE - s) * 0.55 - 0.9 * soaked  : (() => { const X = like.x + x, Z = like.z + z, off = Math.max(hole!.x - X, X - hole!.x - hole!.w, hole!.z - Z, Z - hole!.z - hole!.h), own = off > 420 ? 0 : 1 - smooth(60, 420, off), far = own < 1 ? left(x, z, h, s, n) : 0; return own ? far * (1 - own) + (0.3 + 0.4 * thawed.at(X, Z)) * own : far; })(); data.set([byte(0.502 - a / l / 2), byte(0.502 - b / l / 2), byte(snow + Math.min(0, 0.4 + 0.2 * rolling(x * 0.045, z * 0.045, 66) - snow) * wood), byte((0.3 + 0.5 * rolling(x * per, z * pez, 63)) * (1 - 0.6 * soaked))], n * 4); }
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat); t.wrapS = t.wrapT = ClampToEdgeWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
/** Whether a place lies on a grid. */ export const within = (g: Grid, x: number, z: number) => x >= g.x && z >= g.z && x <= g.x + (g.width - 1) * g.step && z <= g.z + (g.height - 1) * g.step;
/** How much of the sun and of the sky a place among them sees, 0 to 1. Other mountains hold back the sun, with a soft edge; down in a valley there is less sky. `finer`: a part of them in more detail. */
export function lightOn(all: Grid, sun: Vector3, finer?: Grid) {
  const { step } = all, flat = Math.hypot(sun.x, sun.z), climb = sun.y / flat, high = finer ? (x: number, z: number) => straight(within(finer, x, z) ? finer : all, x, z) : (x: number, z: number) => straight(all, x, z);
  return (x: number, z: number, y: number): [clear: number, sky: number] => {
    let clear = 1; for (let d = step; d < 3600 && clear > 0; d += d < 600 ? step : 60) clear = Math.min(clear, 0.5 + ((y + 4 + d * climb - high(x + (sun.x / flat) * d, z + (sun.z / flat) * d)) / d) * 14);
    let sky = 0; for (let k = 0; k < 8; k++) { let up = 0; for (const d of [60, 150, 330, 700]) up = Math.max(up, (high(x + Math.cos(k * 0.7854) * d, z + Math.sin(k * 0.7854) * d) - y) / d); sky += 1 / (1 + up * up); }
    return [Math.max(0, clear), sky / 8];
  };
}
/** All of them but the places in `holes`, where the stage lies or they are drawn in finer detail. `air`: how thick the air over them is; `bare`: metres the land must rise for each metre before no snow holds. `thawed`: as above, for the land of the first hole. `among`: the mountains of which these are a part in finer detail. `reach`: nothing farther than this from the middle is drawn. `near`: metres from the eye up to which the air is that over the stage, and from which it is that of the mountains. `wet`: where falling water keeps the rock dark and bare. */
export function peaks(all: Grid, holes: readonly Hole[], sun: Vector3, { line, air = AIR, bare, thawed, among, reach = Infinity, near, wet }: { line?: number | undefined; air?: number; bare?: number; thawed?: Thawed | undefined; among?: Grid | undefined; reach?: number; near?: readonly [number, number] | undefined; wet?: ((x: number, z: number) => number) | undefined } = {}): Group {
  const { width: W, height: H, step, at } = all, spots = new Float32Array(W * H * 3), normals = new Float32Array(W * H * 3), uv = new Float32Array(W * H * 2), light = new Uint8Array(W * H * 4), lit = among ? lightOn(among, sun, all) : lightOn(all, sun), get = (i: number, j: number) => at[Math.max(0, Math.min(H - 1, j)) * W + Math.max(0, Math.min(W - 1, i))]!;
  for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) {
    const x = all.x + i * step, z = all.z + j * step, y = at[n]!, a = (get(i + 1, j) - get(i - 1, j)) / (2 * step), b = (get(i, j + 1) - get(i, j - 1)) / (2 * step), l = Math.hypot(a, b, 1); spots.set([x, y, z], n * 3); normals.set([-a / l, 1 / l, -b / l], n * 3); uv.set([(i / (W - 1)) * (1 - 1 / SIZE) + 0.5 / SIZE, (j / (H - 1)) * (1 - 1 / SIZE) + 0.5 / SIZE], n * 2);
    const [clear, sky] = lit(x, z, y); light.set([clear * 255, sky * 255, 128, 255 / l], n * 4);
  }
  const index: number[] = [], in0 = (i: number, j: number) => { const x = all.x + (i + 0.5) * step, z = all.z + (j + 0.5) * step; return Math.hypot(x, z) > reach || holes.some((hole) => x > hole.x && x < hole.x + hole.w && z > hole.z && z < hole.z + hole.h); };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { if (in0(i, j)) continue; const a = j * W + i; index.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(spots, 3)); g.setAttribute('normal', new BufferAttribute(normals, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('light', new BufferAttribute(light, 4, true)); g.setIndex(index);
  const m = mountainSurface(picture(all, line, { bare, thawed, hole: holes[0], like: among, wet }), sun, air, GRAIN, PALE, thawed === undefined ? null : { top: thawed.top }); if (near) { const far = m.outputNode as Node<'vec4'>; m.outputNode = vec4(mix(hazed(shownOf(output.rgb.clamp(0, 500) as unknown as Node<'vec3'>)), far.rgb, smoothstep(...near, positionWorld.distance(cameraPosition))), 1); }
  const root = new Group(); root.name = 'peaks'; root.add(new Mesh(g, m)); return root;
}
/** Metres from the eye at which the land of the stage begins to look like the mountains around it, and from which it does. */ const TURNS = [240, 620] as const;
/** How the land of the stage looks from afar: as the mountains around it, from its own finer heights. */
export function ownAfar(own: Grid, all: Grid, sun: Vector3, line?: number): NonNullable<SnowLand['afar']> {
  const MANY = 96, land = picture(own, line, { like: all }), w = (own.width - 1) * own.step, h = (own.height - 1) * own.step, lit = lightOn(all, sun, own), data = new Uint8Array(MANY * MANY * 4);
  for (let j = 0, n = 0; j < MANY; j++) for (let i = 0; i < MANY; i++, n += 4) { const x = own.x + (w * i) / (MANY - 1), z = own.z + (h * j) / (MANY - 1), [clear, sky] = lit(x, z, straight(own, x, z)); data.set([clear * 255, sky * 255, 128, 255], n); }
  const light = new DataTexture(data, MANY, MANY, RGBAFormat); light.magFilter = light.minFilter = LinearFilter; light.needsUpdate = true;
  return (faces, away, beyond) => { const at = positionWorld.xz.sub(vec2(own.x, own.z)).div(vec2(w, h)), on = (many: number) => at.mul(1 - 1 / many).add(0.5 / many) as unknown as Node<'vec2'>; return { /* Beside the road its cuts and banks stay as they are: from the water they draw the bends. */ much: smoothstep(...TURNS, away).mul(smoothstep(3, 14, beyond)), ...mountainLook(land, on(SIZE), faces, texture(light, on(MANY)) as unknown as Node<'vec4'>, vec3(sun.x, sun.y, sun.z), GRAIN, PALE) }; };
}
