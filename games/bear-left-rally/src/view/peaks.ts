/** The real mountains around a stage, from the same survey as its land, with the rock and the snow that the engine lays on its own mountains. */
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RGBAFormat, type Vector3 } from 'three';
import { vec3 } from 'three/tsl';
import { rolling } from '../../../../arctic-engine/core/rolling.ts';
import { mountainSurface } from '../../../../arctic-engine/land/mountain.ts';
import { smoothly, straight, type Grid } from '../sim/survey.ts';

/** Points of the picture to each side, and metres the land must rise for each metre before it is bare. */
const SIZE = 1024, BARE = 0.95;
/** Which way the ground faces, where snow lies, and how light the rock is. Gullies and ledges finer than the survey are invented. */
function picture(all: Grid) {
  const long = (all.width - 1) * all.step, deep = (all.height - 1) * all.step, dx = long / (SIZE - 1), dz = deep / (SIZE - 1), high = new Float32Array(SIZE * SIZE), data = new Uint8Array(SIZE * SIZE * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let j = 0, n = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, n++) high[n] = smoothly(all, all.x + i * dx, all.z + j * dz);
  const steep = (i: number, j: number, h: Float32Array) => { const at = (a: number, b: number) => h[Math.max(0, Math.min(SIZE - 1, b)) * SIZE + Math.max(0, Math.min(SIZE - 1, a))]!; return [(at(i + 1, j) - at(i - 1, j)) / (2 * dx), (at(i, j + 1) - at(i, j - 1)) / (2 * dz)] as const; }, fine = new Float32Array(SIZE * SIZE);
  for (let j = 0, n = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, n++) { const [a, b] = steep(i, j, high), s = Math.min(1.4, Math.hypot(a, b)), x = i * dx, z = j * dz, rib = Math.abs(rolling(x * 0.021, z * 0.021, 61) - 0.5) * 2; fine[n] = high[n]! + s * s * ((rib - 0.3) * 20 + (rolling(x * 0.06, z * 0.06, 62) - 0.5) * 9); }
  for (let j = 0, n = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, n++) { const [a, b] = steep(i, j, fine), s = Math.hypot(a, b), l = Math.hypot(1, s); data.set([byte(0.502 - a / l / 2), byte(0.502 - b / l / 2), byte(0.5 + (BARE - s) * 0.55), byte(0.3 + 0.5 * rolling(i * 0.05, j * 0.05, 63))], n * 4); }
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat); t.wrapS = t.wrapT = ClampToEdgeWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
/** All of them but the place where the stage lies. */
export function peaks(all: Grid, hole: { readonly x: number; readonly z: number; readonly w: number; readonly h: number }, sun: Vector3): Group {
  const { width: W, height: H, step, at } = all, spots = new Float32Array(W * H * 3), normals = new Float32Array(W * H * 3), uv = new Float32Array(W * H * 2), light = new Uint8Array(W * H * 4), flat = Math.hypot(sun.x, sun.z), climb = sun.y / flat, get = (i: number, j: number) => at[Math.max(0, Math.min(H - 1, j)) * W + Math.max(0, Math.min(W - 1, i))]!;
  for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) {
    const x = all.x + i * step, z = all.z + j * step, y = at[n]!, a = (get(i + 1, j) - get(i - 1, j)) / (2 * step), b = (get(i, j + 1) - get(i, j - 1)) / (2 * step), l = Math.hypot(a, b, 1); spots.set([x, y, z], n * 3); normals.set([-a / l, 1 / l, -b / l], n * 3); uv.set([(i / (W - 1)) * (1 - 1 / SIZE) + 0.5 / SIZE, (j / (H - 1)) * (1 - 1 / SIZE) + 0.5 / SIZE], n * 2);
    // Other mountains hold back the sun, with a soft edge; down in a valley there is less sky.
    let clear = 1; for (let d = step; d < 3600 && clear > 0; d += d < 600 ? step : 60) clear = Math.min(clear, 0.5 + ((y + 4 + d * climb - straight(all, x + (sun.x / flat) * d, z + (sun.z / flat) * d)) / d) * 14);
    let sky = 0; for (let k = 0; k < 8; k++) { let up = 0; for (const d of [60, 150, 330, 700]) up = Math.max(up, (straight(all, x + Math.cos(k * 0.7854) * d, z + Math.sin(k * 0.7854) * d) - y) / d); sky += 1 / (1 + up * up); }
    light.set([Math.max(0, clear) * 255, (sky / 8) * 255, 128, 255 / l], n * 4);
  }
  const index: number[] = [], in0 = (i: number, j: number) => { const x = all.x + (i + 0.5) * step, z = all.z + (j + 0.5) * step; return x > hole.x && x < hole.x + hole.w && z > hole.z && z < hole.z + hole.h; };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { if (in0(i, j)) continue; const a = j * W + i; index.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(spots, 3)); g.setAttribute('normal', new BufferAttribute(normals, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('light', new BufferAttribute(light, 4, true)); g.setIndex(index);
  const root = new Group(); root.name = 'peaks'; root.add(new Mesh(g, mountainSurface(picture(all), sun, 0.13, 1.9, vec3(0.13, 0.126, 0.12)))); return root;
}
