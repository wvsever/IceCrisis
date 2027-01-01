/** What stands on the hills of a Norwegian stage, drawn from the list of the rules: snowy spruces, red cabins with a flag, cairns with a red T, racks of drying cod, and rocks. All of it is made in code. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, LOD, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { float, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boulder, heap, rockSurface } from '../../../../arctic-engine/land/rocks.ts';
import { CABIN, RACK } from '../sim/scenery.ts';
import { ROCK, type Body, type Kind } from '../sim/solid.ts';
import type { Stage } from '../sim/stage.ts';

const UP = new Vector3(0, 1, 0), chance = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Trees are kept in squares of this size, so that those out of sight cost nothing, and from these distances on they have a lighter shape and one that is only cones. */
const SQUARE = 64, LIGHTER = [0, 62, 190] as const;
/** One colour for all points of a shape. */
function dyed(g: BufferGeometry, colour: number) { const o = g.index ? g.toNonIndexed() : g, c = new Color(colour), n = o.attributes.position!.count, data = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.toArray(data, k * 3); o.setAttribute('color', new BufferAttribute(data, 3)); o.deleteAttribute('uv'); return o; }
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new BoxGeometry(w, h, d).translate(x, y, z);

/** One bough seen from above: a stem with twigs full of needles, and snow along them. What is between the twigs is open. The left half has much snow, the right half little. */
function boughs() {
  const size = 512, c = document.createElement('canvas'); c.width = size * 2; c.height = size; const x = c.getContext('2d')!; x.lineCap = 'round'; let n = 0; const some = () => chance(n++, 21);
  for (const snowy of [1, 0]) {
    const mid = snowy ? size * 0.5 : size * 1.5, twig = (x0: number, y0: number, a: number, long: number) => {
      const dx = Math.cos(a), dy = Math.sin(a);
      for (let d = 0; d < long; d += 3.2) for (const side of [-1, 1]) { const q = a + side * (0.75 + some() * 0.4), l = 17 * (1 - (d / long) * 0.45) * (0.75 + some() * 0.5), px = x0 + dx * d, py = y0 + dy * d, g = 30 + some() * 34; x.strokeStyle = `rgb(${g * 0.55 + 6},${g + 16},${g * 0.72 + 8})`; x.lineWidth = 2.6; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(q) * l, py + Math.sin(q) * l); x.stroke(); }
      // Snow lies in lumps on the twig and leaves its needles out at the sides.
      for (let d = 0; d < long * 0.94; d += 5) if (some() < (snowy ? 0.93 : 0.34)) { const r = (snowy ? 9.5 : 5) * (0.6 + some() * 0.7) * (1 - (d / long) * 0.4), b = 222 + some() * 26; x.fillStyle = `rgb(${b - 8},${b},${Math.min(255, b + 5)})`; x.beginPath(); x.ellipse(x0 + dx * d + (some() - 0.5) * 5, y0 + dy * d + (some() - 0.5) * 5, r * 1.3, r, a, 0, 7); x.fill(); }
    };
    // The stem runs up the picture, from the trunk at its foot.
    for (let y = size * 0.95; y > size * 0.14; y -= 27) { const part = 1 - y / size, long = size * 0.5 * Math.sin(Math.min(1, (part + 0.1) * 1.35) * Math.PI * 0.5) * (1 - part ** 2.2) * (0.82 + some() * 0.2); for (const side of [-1, 1]) twig(mid, y, -Math.PI / 2 + side * (0.95 + some() * 0.2), Math.max(24, long)); }
    twig(mid, size * 0.97, -Math.PI / 2, size * 0.92);
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
/** A spruce one metre tall: rings of boughs that hang, each a folded leaf with the picture of a bough on it, and a dark core so that nobody looks through. The colour of its points is how much light gets there. */
function spruce(seed: number, rings: number, around: number, broad = 0.42): BufferGeometry {
  const at: number[] = [], uv: number[] = [], shade: number[] = [];
  for (let r = 0; r < rings; r++) {
    const part = r / rings, y = 0.07 + 0.88 * part, reach = (0.205 * (1 - part) ** 0.8 + 0.02) * (0.85 + 0.3 * chance(seed * 31 + r, 1)), many = Math.max(5, Math.round(around * (1 - part * 0.45)));
    for (let b = 0; b < many; b++) {
      const k = seed * 997 + r * 41 + b, a = (b + r * 0.5 + (chance(k, 2) - 0.5) * 0.6) * ((Math.PI * 2) / many), long = reach * (0.75 + 0.45 * chance(k, 3)), wide = long * broad, sag = long * (0.35 + 0.4 * chance(k, 4)) * (1 - part * 0.9), c = Math.cos(a), s = Math.sin(a), from = chance(k, 5) < 0.6 ? 0 : 0.5;
      // Two lengths of it, and its sides hang a little lower than its stem.
      const rows = [[0, 0.02, 0.5], [0.55, -sag * 0.3, 0.82], [1, -sag, 1]] as const, put = (row: number, side: number) => { const [out, up, light] = rows[row]!, o = out * long, w = side * wide; at.push(c * o - s * w, y + up - Math.abs(side) * long * 0.13, s * o + c * w); uv.push(from + 0.25 + side * 0.245, 0.02 + out * 0.96); shade.push(light, light, light); };
      for (const row of [0, 1]) for (const side of [-1, 0]) { put(row, side); put(row, side + 1); put(row + 1, side); put(row, side + 1); put(row + 1, side + 1); put(row + 1, side); }
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(shade), 3));
  // Light falls on it as on a soft cone, not on each leaf by itself.
  const normal = new Float32Array(at.length); for (let k = 0; k < at.length; k += 3) { const v = new Vector3(at[k]!, 0, at[k + 2]!).normalize(); v.y = 0.75; v.normalize().toArray(normal, k); } g.setAttribute('normal', new BufferAttribute(normal, 3)); return g;
}
/** What is inside: a trunk, and dark old boughs. */
const core = () => mergeGeometries([dyed(new CylinderGeometry(0.006, 0.017, 0.5, 6, 1, true).translate(0, 0.17, 0), 0x3a2d24), dyed(new ConeGeometry(0.055, 0.82, 8, 1, true).translate(0, 0.52, 0), 0x0f1d15)])!;
/** The same from far away: a few ragged cones. */
function afar(seed: number): BufferGeometry {
  const green = new Color(0x15241b), snow = new Color(0x9fb0b6), c = new Color(), parts = [0, 1, 2, 3].map((n) => {
    const r = 0.19 * (1 - n * 0.22), g = new ConeGeometry(r, 0.42 - n * 0.04, 9, 1, true).translate(0, 0.27 + n * 0.19, 0).toNonIndexed(), p = g.attributes.position!, data = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) { const a = Math.round(Math.atan2(p.getZ(k), p.getX(k)) * 10), low = p.getY(k) < 0.2 + n * 0.19, out = low ? 0.72 + 0.55 * chance(a + seed * 7 + n * 19, 8) : 1; p.setXYZ(k, p.getX(k) * out, p.getY(k), p.getZ(k) * out); c.copy(green).lerp(snow, low ? 0.15 + 0.3 * chance(a, n) : 0.62).toArray(data, k * 3); }
    g.setAttribute('color', new BufferAttribute(data, 3)); g.deleteAttribute('uv'); g.computeVertexNormals(); return g;
  }); return mergeGeometries(parts)!;
}

/** A red cabin with white frames and snow on its roof; its length lies along z. The glass is a shape of its own, as it shines. */
function cabin() {
  const red = 0x7e1f17, white = 0xdcdfdc, { half, deep } = CABIN, long = half - 0.3, wide = deep - 0.35, high = 2.5, top = 1.35, parts = [dyed(box(wide * 2 + 0.1, 3, long * 2 + 0.1, 0, -1.2, 0), 0x4c4a48), dyed(box(wide * 2, high, long * 2, 0, high / 2 + 0.3, 0), red)], eaves = high + 0.3;
  // Boards on the walls, the gables, and the corners in white.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 24; k++) parts.push(dyed(box(0.03, high, 0.05, s * (wide + 0.012), high / 2 + 0.3, -long + ((k + 0.5) * long) / 12), 0x6a1913));
    for (let k = 0; k < 16; k++) { const x = -wide + ((k + 0.5) * wide) / 8; parts.push(dyed(box(0.05, high + (1 - Math.abs(x) / wide) * top, 0.03, x, (high + (1 - Math.abs(x) / wide) * top) / 2 + 0.3, s * (long + 0.012)), 0x6a1913)); }
    const gable = new BufferGeometry(); gable.setAttribute('position', new BufferAttribute(new Float32Array(s > 0 ? [-wide, eaves, long, wide, eaves, long, 0, eaves + top, long] : [wide, eaves, -long, -wide, eaves, -long, 0, eaves + top, -long]), 3)); gable.computeVertexNormals(); parts.push(dyed(gable, red));
    for (const e of [-1, 1]) parts.push(dyed(box(0.16, high, 0.16, s * wide, high / 2 + 0.3, e * long), white));
    const lean = Math.atan2(top, wide), slope = Math.hypot(top, wide) + 0.45, roof = (thick: number, over: number, colour: number, more: number) => parts.push(dyed(new BoxGeometry(slope + more, thick, long * 2 + 0.9 + more).rotateZ(-s * lean).translate(s * ((slope / 2 - 0.02) * Math.cos(lean)), eaves + top - (slope / 2) * Math.sin(lean) + over, 0), colour)); roof(0.12, 0.08, 0x2b2826, 0); roof(0.34, 0.31, 0xe6edf1, 0.1);
  }
  parts.push(dyed(box(0.55, 1.4, 0.55, 0.5, eaves + top + 0.2, -long * 0.4), 0x5d5a57), dyed(box(0.66, 0.2, 0.66, 0.5, eaves + top + 0.98, -long * 0.4), 0xe6edf1), dyed(box(0.06, 2, 0.95, -wide - 0.03, 1.35, 0.1), 0x24453a));
  const glass: BufferGeometry[] = [], window = (x: number, z: number, side: boolean) => { const w = 0.95, h = 0.95, y = 1.75, flat = (a: number, b: number, d: number) => (side ? new BoxGeometry(d, b, a) : new BoxGeometry(a, b, d)).translate(x, y, z); parts.push(dyed(flat(w + 0.26, h + 0.26, 0.05), white)); glass.push(flat(w, h, 0.08)); for (const [a, b] of [[0.06, h], [w, 0.06]] as const) parts.push(dyed(flat(a, b, 0.11), white)); };
  for (const s of [-1, 1]) { window(s * (wide + 0.03), -1.75, true); window(s * (wide + 0.03), 1.75, true); window(0, s * (long + 0.03), false); }
  return { walls: mergeGeometries(parts)!, glass: mergeGeometries(glass.map((g) => g.toNonIndexed()))! };
}
/** A rack as they stand along the coast: poles in pairs, rails between them, and cod hung up by the tail, two and two. Its length lies along z. */
function rack() {
  const wood = 0x6d6156, { half, deep, high } = RACK, long = half - 0.2, foot = deep - 0.15, parts: BufferGeometry[] = [], lean = Math.atan2(foot, high), rail = (x: number, y: number) => parts.push(dyed(new CylinderGeometry(0.035, 0.035, long * 2 + 0.3, 6).rotateX(Math.PI / 2).translate(x, y, 0), wood));
  for (let k = 0; k < 5; k++) for (const s of [-1, 1]) parts.push(dyed(new CylinderGeometry(0.045, 0.06, high + 0.9, 7).rotateZ(s * lean).translate(s * foot * 0.5 * 0.94, high / 2 - 0.1, -long + (k * long) / 2), wood));
  rail(0, high - 0.1); for (const y of [1.45, 2.15, 2.8]) for (const s of [-1, 1]) {
    const x = s * foot * (1 - y / high); rail(x, y);
    for (let k = 0; k < 34; k++) { const n = k + y * 100 + s * 7, size = 0.5 + 0.18 * chance(n, 3); if (chance(n, 4) < 0.1) continue; parts.push(dyed(new ConeGeometry(0.075, size, 5).scale(0.55, 1, 1).rotateX((chance(n, 5) - 0.5) * 0.3).translate(x + s * 0.03, y - size / 2, -long + 0.2 + (k * (long * 2 - 0.4)) / 33), chance(n, 6) < 0.5 ? 0xa39377 : 0x857459)); }
  }
  return mergeGeometries(parts)!;
}
/** The flag of Norway, in its own measures: 22 by 16. */
export function flag() {
  const c = document.createElement('canvas'); c.width = 352; c.height = 256; const x = c.getContext('2d')!, u = 16, fill = (colour: string, ...r: readonly [number, number, number, number][]) => { x.fillStyle = colour; for (const [a, b, w, h] of r) x.fillRect(a * u, b * u, w * u, h * u); };
  fill('#ba0c2f', [0, 0, 22, 16]); fill('#ffffff', [6, 0, 4, 16], [0, 6, 22, 4]); fill('#00205b', [7, 0, 2, 16], [0, 7, 22, 2]); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return new MeshStandardMaterial({ map: t, roughness: 0.8, side: DoubleSide });
}

/** `dark`: how much the windows shine, 0 to 1. */
export function norway({ road, ground, solid }: Stage, wind: { readonly x: number; readonly z: number }, dark: number): Group {
  const root = new Group(), of = (kind: Kind) => solid.all.filter((b) => b.kind === kind), coloured = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), still = (m: Mesh) => { m.castShadow = m.receiveShadow = true; return m; };
  const lowest = (b: Body, far: number) => { let low = Infinity; for (let k = 0; k < 8; k++) low = Math.min(low, ground.height(b.x + Math.cos(k * 0.785) * far, b.z + Math.sin(k * 0.785) * far)); return low; }, stand = new Matrix4(), turn = new Quaternion();

  // Spruces, square by square. Snow weighs on boughs seen from both sides.
  const wood = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide }), needles = new MeshStandardMaterial({ map: boughs(), vertexColors: true, roughness: 0.95, side: DoubleSide, alphaTest: 0.4 }), inside = core(), shapes = [0, 1, 2].map((n) => [[[spruce(n + 1, 19, 10), needles], [inside, wood]], [[spruce(n + 1, 10, 6, 0.6), needles], [inside, wood]], [[afar(n), wood]]] as const), squares = new Map<string, Body[]>();
  for (const b of of('tree')) { const k = `${Math.floor(b.x / SQUARE)},${Math.floor(b.z / SQUARE)},${b.n % shapes.length}`, had = squares.get(k); if (had) had.push(b); else squares.set(k, [b]); }
  for (const [key, trees] of squares) {
    const [i, j, n] = key.split(',').map(Number) as [number, number, number], middle = new Vector3((i + 0.5) * SQUARE, ground.height(trees[0]!.x, trees[0]!.z), (j + 0.5) * SQUARE), o = new LOD(); o.position.copy(middle);
    shapes[n]!.forEach((parts, level) => { const both = new Group(); for (const [g, skin] of parts) { const m = new InstancedMesh(g, skin, trees.length); trees.forEach((b, k) => { const y = ground.height(b.x, b.z), tall = b.top - y, wide = tall * (0.85 + 0.3 * chance(b.id, 9)); turn.setFromAxisAngle(UP, b.id * 2.4); m.setMatrixAt(k, stand.compose(new Vector3(b.x, y - 0.1, b.z).sub(middle), turn, new Vector3(wide, tall, wide))); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); both.add(m); } o.addLevel(both, LIGHTER[level]!); }); root.add(o);
  }

  // Rocks: old grey gneiss with snow on top.
  const stone = new MeshStandardNodeMaterial({ metalness: 0 }); Object.assign(stone, rockSurface({ snow: float(1), rough: float(0.75), bands: float(0.35), deep: vec3(0.05, 0.052, 0.055), light: vec3(0.22, 0.22, 0.215) }));
  const rocks = [3, 8, 15, 21].map((seed) => { const lie = (n: number, x: number, y: number, z: number, w: number, h: number) => ({ shape: boulder(seed * 5 + n, 0.11), at: new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, seed + n * 2), new Vector3(w, h, w * 0.9)) }), g = heap([lie(0, 0, 0.25, 0, 1, 1.05), lie(1, 0.75, 0.05, 0.3, 0.55, 0.6), lie(2, -0.45, 0, -0.7, 0.5, 0.5), lie(3, -0.3, -0.05, 0.8, 0.38, 0.4)]); g.computeBoundingBox(); const b = g.boundingBox!; return { g, wide: 1 / Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z), tall: 1 / b.max.y }; });
  for (const b of of('rock')) { const { g, wide, tall } = rocks[b.n % rocks.length]!, m = still(new Mesh(g, stone)); m.position.set(b.x, lowest(b, b.r), b.z); m.scale.set(b.r * wide * 1.08, ROCK * b.r * tall, b.r * wide * 1.08); m.rotation.y = b.n * 2.4; root.add(m); }

  // Cairns as hikers build them, with the red T of the marked trails on the side of the road.
  const pile = mergeGeometries(Array.from({ length: 15 }, (_, n) => { const row = n < 6 ? 0 : n < 11 ? 1 : n < 14 ? 2 : 3, in2 = [6, 5, 3, 1][row]!, a = ((n * 6.2832) / in2) + row, r = [0.4, 0.27, 0.14, 0][row]!, size = [0.34, 0.3, 0.27, 0.25][row]!; return boulder(n + 2).scale(size, size * 0.8, size).rotateY(n).translate(Math.cos(a) * r, 0.12 + row * 0.36, Math.sin(a) * r); }))!, red = new MeshStandardMaterial({ color: 0xc01f16, roughness: 0.7 }), sign = mergeGeometries([new BoxGeometry(0.34, 0.09, 0.02).translate(0, 0.14, 0), new BoxGeometry(0.1, 0.34, 0.02)])!.translate(0, 0.72, 0.5);
  for (const b of of('cairn')) { const p = road.pointAt(b.s), g = new Group(); g.add(still(new Mesh(pile, stone)), new Mesh(sign, red)); g.position.set(b.x, lowest(b, 0.5), b.z); g.rotation.y = Math.atan2(p.x - b.x, p.z - b.z); root.add(g); }

  const racks = of('rack'); if (racks.length) { const shape = rack(); for (const b of racks) { const p = road.pointAt(b.s), m = still(new Mesh(shape, coloured)); m.position.set(b.x, lowest(b, 2), b.z); m.rotation.y = Math.atan2(p.tx, p.tz); root.add(m); } }

  // Cabins, each with its flag in the wind.
  const homes = of('cabin'); if (homes.length) {
    const { walls, glass } = cabin(), light = new MeshStandardMaterial({ color: 0x2a3338, roughness: 0.15, emissive: 0xffb45e, emissiveIntensity: 0.25 + 2.2 * dark }), cloth = flag(), mast = new MeshStandardMaterial({ color: 0xe8ebec, roughness: 0.5 }), waves = new PlaneGeometry(1.76, 1.28, 14, 1).translate(0.88, 0, 0), p = waves.attributes.position!;
    for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 4.2) * 0.09 * p.getX(k)); waves.computeVertexNormals();
    for (const b of homes) {
      const at = road.pointAt(b.s), g = new Group(); g.position.set(b.x, lowest(b, 2.5) + 0.1, b.z); g.rotation.y = Math.atan2(at.tx, at.tz); g.add(still(new Mesh(walls, coloured)), new Mesh(glass, light)); root.add(g);
      const out = Math.sign(b.side), x = b.x - at.tz * out * 1.2 + at.tx * 6, z = b.z + at.tx * out * 1.2 + at.tz * 6, y = ground.height(x, z), pole = still(new Mesh(new CylinderGeometry(0.035, 0.055, 7.4, 8).translate(0, 3.5, 0), mast)), f = still(new Mesh(waves, cloth)); pole.position.set(x, y, z); f.position.set(x, y + 6.4, z); f.rotation.y = Math.atan2(-wind.z, wind.x); root.add(pole, f);
    }
  }
  return root;
}
