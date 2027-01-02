/**
 * The bridges of a stage and its bare asphalt. The rails on the shoulders before and after a bridge are always drawn here.
 * Asphalt, concrete and railings are drawn here too, unless the landscape of the Arctic Factory brings its own, which stand on the same numbers.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DataTexture, DoubleSide, Group, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RedFormat, Vector3, type Material } from 'three';
import { abs, attribute, float, fract, fwidth, max, mix, positionWorld, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { hangs } from './hanging.ts';
import { dashed, stigfossen } from './stigfossen.ts';
import { arch, masonry, parapets } from './stone.ts';
import { LOW, RUN, type Body } from '../sim/solid.ts';
import { HUNG, TAR, type Stage } from '../sim/stage.ts';

/** Half the width of the deck, and a bridge with a road so many metres over the sea is one long arch. */
const HALF = 3.8, HIGH = 15;
type Outline = (s: number) => readonly (readonly [side: number, up: number])[];

/** Draws an outline along the road from `a` to `b`. Seen from its start the outline goes around clockwise. `open`: it is a line and not a ring. */
function along({ road, level }: Stage, a: number, b: number, every: number, outline: Outline, open = false): BufferGeometry {
  const many = Math.max(1, Math.round((b - a) / every)), rows = Array.from({ length: many + 1 }, (_, n) => { const s = a + ((b - a) * n) / many, y = level(s); return outline(s).map(([side, up]) => { const p = road.pointAt(s, side); return [p.x, y + up, p.z] as const; }); });
  const at: number[] = [], uv: number[] = [], wide = rows[0]!.length; for (let n = 0; n < many; n++) for (let k = 0; k < (open ? wide - 1 : wide); k++) { const m = (k + 1) % wide, s0 = a + ((b - a) * n) / many, s1 = a + ((b - a) * (n + 1)) / many, o = outline(s0)[k]![0], i = outline(s0)[m]![0], p = rows[n]![k]!, q = rows[n]![m]!, r = rows[n + 1]![m]!, t = rows[n + 1]![k]!; at.push(...p, ...q, ...r, ...p, ...r, ...t); uv.push(o, s0, i, s0, i, s1, o, s0, i, s1, o, s1); }
  if (!open) for (const [row, end] of [[rows[0]!, true], [rows[many]!, false]] as const) for (let k = 1; k < wide - 1; k++) at.push(...row[0]!, ...row[end ? k + 1 : k]!, ...row[end ? k : k + 1]!);
  // Metres to the side and along the road; the ends need none.
  while (uv.length < (at.length / 3) * 2) uv.push(0);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); return g;
}
/** A ring of corners around a line, for pipes and rails. */
const around = (side: number, up: number, r: number) => [0, 1, 2, 3, 4, 5].map((k) => [side - Math.cos((k * Math.PI) / 3) * r, up + Math.sin((k * Math.PI) / 3) * r] as const);

/** `shade`: the landscape of the Factory has the concrete and the railings, but nothing as large as its bridges throws shadows; so the railings are on this layer, which only the shadows see. */
export function bridges(stage: Stage, shade: number | null, dark = 0): Group {
  const root = new Group(), { road, level, bed, solid, across: { rail: RAIL } } = stage, show = (g: BufferGeometry, m: Material) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; root.add(o); return o; };
  const concrete = new MeshStandardMaterial({ color: 0x8d8f8e, roughness: 0.86, side: DoubleSide }), rust = new MeshStandardMaterial(stage.hung ? { color: 0xdfe3e4, roughness: 0.45, metalness: 0.15 } : { color: 0x43342b, roughness: 0.7, metalness: 0.3 }), teal = new MeshStandardMaterial({ color: 0x1f9aa3, roughness: 0.4 }), zinc = new MeshStandardMaterial({ color: 0x9aa2a6, roughness: 0.45, metalness: 0.7, side: DoubleSide });
  // Old asphalt with pale stones in it, and painted lines: white at both edges, and nine metres of yellow with three of road between in the middle. Nothing lies on it.
  const tar = new MeshStandardNodeMaterial({ side: DoubleSide }), at = attribute('uv', 'vec2') as unknown as Node<'vec2'>, across = at.x, p = positionWorld.xz, worn = texture(clouds(), p.mul(0.07)).z, stones = texture(clouds(), p.mul(1.31)).z.mul(0.5).add(texture(clouds(), vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6))).mul(2.37).add(worn)).z.mul(0.5)), soft = fwidth(across).max(0.004);
  const line = (middle: number) => smoothstep(soft.negate(), soft, abs(across.abs().sub(middle)).sub(0.055)).oneMinus(), white = line(3.1), yellow = line(0).mul(step(fract(at.y.div(12)), 0.75)), chipped = smoothstep(0.25, 0.42, stones).mul(0.5).add(0.5), wheels = smoothstep(0, 0.75, abs(across.abs().sub(1.5))).oneMinus();
  tar.colorNode = mix(mix(vec3(0.058, 0.06, 0.063).mul(worn.mul(0.7).add(0.65)).mul(stones.mul(0.7).add(0.65)).mul(wheels.mul(0.16).oneMinus()), vec3(0.62), white.mul(chipped)), vec3(0.6, 0.36, 0.05), yellow.mul(chipped)); tar.roughnessNode = float(0.9).sub(wheels.mul(0.1)).sub(max(white, yellow).mul(0.2));
  // The road over Sognefjellet is so narrow that it has no line in the middle, only short dashes at its edges. Melt water stands where the rules have it.
  if (stage.walls) {
    const WIDE = 24, HALF2 = 4.4, many = Math.ceil(road.length), data = new Uint8Array(WIDE * many); for (let j = 0; j < many; j++) for (let i = 0; i < WIDE; i++) data[j * WIDE + i] = Math.round(255 * stage.walls.wet(j + 0.5, ((i + 0.5) / WIDE * 2 - 1) * HALF2)); const pool = new DataTexture(data, WIDE, many, RedFormat); pool.minFilter = pool.magFilter = LinearFilter; pool.needsUpdate = true;
    const dash = line(3.35).mul(step(fract(at.y.div(2)), 0.5)).mul(chipped), water = smoothstep(0.3, 0.75, texture(pool, vec2(across.div(HALF2).mul(0.5).add(0.5), at.y.div(many))).x.add(stones.sub(0.5).mul(0.35)).add(worn.sub(0.5).mul(0.3))), old = vec3(0.1, 0.101, 0.103).mul(worn.mul(0.6).add(0.7)).mul(stones.mul(0.6).add(0.7)).mul(wheels.mul(0.1).oneMinus());
    tar.colorNode = mix(old, vec3(0.62), dash).mul(water.mul(0.55).oneMinus()); tar.roughnessNode = mix(float(0.9), float(0.24), water);
  }
  // Nor has the road up Trollstigen, and its asphalt has gone as pale as the rock.
  if (stage.fenced) { const dash = line(3.3).mul(dashed(at.y)).mul(chipped); tar.colorNode = mix(vec3(0.118, 0.121, 0.127).mul(worn.mul(0.6).add(0.7)).mul(stones.mul(0.6).add(0.7)).mul(wheels.mul(0.14).oneMinus()), vec3(0.66), dash); tar.roughnessNode = float(0.9).sub(dash.mul(0.2)); }
  const post = (kind: InstancedMesh, n: number, s: number, side: number, up = 0) => { const q = road.pointAt(s, side); kind.setMatrixAt(n, new Matrix4().compose(new Vector3(q.x, level(s) + up, q.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(q.tx, q.tz)), new Vector3(1, 1, 1))); };
  const posts = (many: number, g: BufferGeometry, m: Material) => { const o = new InstancedMesh(g, m, many); o.castShadow = o.receiveShadow = true; root.add(o); return o; };

  // The asphalt, in lengths of which those out of sight cost nothing. On a bridge it ends at the kerbs.
  if (shade === null && stage.paved) {
    const { tunnel } = stage, ends = [0, ...(tunnel ? [tunnel.from, tunnel.to] : []), ...stage.bridges.flat(), road.length];
    for (let k = 0; k + 1 < ends.length; k++) {
      // In a tunnel the floor is drawn with it.
      const a = ends[k]!, b = ends[k + 1]!; if (tunnel && a === tunnel.from) continue; const deck = k % 2, many = Math.ceil((b - a) / 90), [l, w] = deck && stage.hung ? HUNG.deck : deck ? [0.2 - RAIL, RAIL - 0.2] : [-TAR, TAR], foot = deck ? 0 : -0.5;
      for (let n = 0; n < many; n++) show(along(stage, a + ((b - a) * n) / many, a + ((b - a) * (n + 1)) / many, 2, () => [[l! - 0.02, foot], [l!, -0.015], [0, 0.005], [w, -0.015], [w + 0.02, foot]], true), tar);
    }
  }
  if (stage.fenced) { root.add(stigfossen(stage, (from, to, outline) => along(stage, from, to, 0.5, outline))); return root; }
  const stone = stage.stone ? masonry() : null;
  for (const [a, b] of stage.bridges) {
    const long = b - a, high = Math.max(...[0.25, 0.5, 0.75].map((u) => level(a + long * u))) > HIGH, spans = high ? 4 : Math.max(1, Math.round(long / 22)), bay = long / spans;
    // Deepest over the piers: two of them under the high bridge, and a row of round columns in pairs under the others.
    const deep = (s: number) => { const t = (s - a) / bay, near = high ? Math.min(Math.abs(t - 1), Math.abs(t - 3)) : Math.abs(t - Math.round(t)) * 2; return high ? long * (0.0105 + 0.0165 * Math.max(0, 1 - near) ** 2) : bay * (0.045 + 0.022 * (1 - Math.min(1, near * 2))); }, w = HALF * 0.58, every = high ? 3 : bay / 8;
    const body = () => {
      if (stage.stone) { arch(stage, a, b, (from, to, outline) => along(stage, from, to, 0.5, outline), (g) => show(g, stone!)); return; }
      if (stage.hung) { hangs(stage, a, b, (outline, every) => along(stage, a, b, every, outline), root, dark); return; }
      if (high) show(along(stage, a, b, every, (s) => [[-HALF, -0.06], [HALF, -0.06], [HALF, -0.34], [w + 0.25, -0.62], [w, -0.88], [w * 0.94, -deep(s) - 0.08], [-w * 0.94, -deep(s) - 0.08], [-w, -0.88], [-w - 0.25, -0.62], [-HALF, -0.34]]), concrete);
      else { show(along(stage, a, b, every, () => [[-HALF, -0.06], [HALF, -0.06], [HALF, -0.38], [-HALF, -0.38]]), concrete); for (const c of [-2.3, 2.3]) show(along(stage, a, b, every, (s) => [[c - 0.9, -0.36], [c + 0.9, -0.36], [c + 0.78, -0.36 - deep(s)], [c - 0.78, -0.36 - deep(s)]]), concrete); }
      for (let k = 0; k <= spans; k++) {
        const s = a + k * bay, q = road.pointAt(s), top = level(s), foot = bed.height(q.x, q.z) - 2, place = (g: BufferGeometry, side = 0) => { const o = show(g, concrete), to = road.pointAt(s, side); o.position.set(to.x, 0, to.z); o.rotation.y = Math.atan2(q.tx, q.tz); };
        if (k === 0 || k === spans) place(new BoxGeometry(HALF * 1.94, 5.6, 2).translate(0, top - 3.15, k ? -0.9 : 0.9));
        else if (high) { if (k === 2) continue; const up = top - deep(s) + 0.4; place(new BoxGeometry(w * 1.88, up - foot, 3.1).translate(0, (up + foot) / 2, 0)); place(new BoxGeometry(w * 2.7, 3, 6.2).translate(0, foot + 1.3, 0)); }
        else { const up = top - 0.36 - bay * 0.067; place(new BoxGeometry(4.7, 1.1, 0.9).translate(0, up - 0.5, 0)); for (const c of [-2.35, 2.35]) place(new CylinderGeometry(0.55, 0.55, up - foot, 16).translate(0, (up + foot) / 2, 0), c); }
      }
    }; if (shade === null) body(); if (stage.stone) continue;
    const from = root.children.length, many = Math.max(2, Math.round(long / 2)), stand = posts((many + 1) * 2, new BoxGeometry(0.07, 1.25, 0.11).translate(0, 0.52, 0), rust);
    for (const way of [-1, 1]) {
      show(along(stage, a, b, every, () => [[way * RAIL - 0.2, 0.14], [way * RAIL + 0.2, 0.14], [way * RAIL + 0.2, -0.1], [way * RAIL - 0.2, -0.1]]), concrete); for (const [up, r] of [[1.08, 0.055], [0.71, 0.038], [0.37, 0.038]] as const) show(along(stage, a, b, 3, () => around(way * RAIL, up, r)), rust);
      // At the edges of a wide deck stand white bars under a blue-green hand rail.
      if (stage.hung) { const o = HUNG.outer[way < 0 ? 0 : 1]!; show(along(stage, a, b, 3, () => around(o, 1.3, 0.06)), teal); for (const up of [1.12, 0.14]) show(along(stage, a, b, 3, () => around(o, up, 0.03)), rust); const bars = posts(Math.round(long / 0.5), new BoxGeometry(0.03, 1.15, 0.03).translate(0, 0.65, 0), rust); for (let n = 0; n < bars.count; n++) post(bars, n, a + (n + 0.5) * (long / bars.count), o); }
      for (let n = 0; n <= many; n++) post(stand, (way > 0 ? many + 1 : 0) + n, a + 0.05 + ((long - 0.1) * n) / many, way * RAIL);
    }
    if (shade !== null) for (const o of root.children.slice(from)) o.layers.set(shade);
  }
  if (stone) { for (const g of parapets(stage)) show(g, stone); return root; }
  // The rails of steel on both shoulders, where the rules have them.
  const rails = solid.all.filter((o): o is Body => o.kind === 'rail' && !stage.bridges.some(([a, b]) => o.s > a && o.s < b)), stand = posts(Math.max(1, rails.length), new BoxGeometry(0.11, 1.9, 0.07).translate(0, -0.2, 0), zinc); stand.count = rails.length;
  rails.forEach((o, n) => post(stand, n, o.s, o.side + Math.sign(o.side) * 0.1));
  for (const [a, b] of stage.bridges) for (const [from, to] of [[Math.max(a - RUN, stage.tunnel && stage.tunnel.to < a ? stage.tunnel.to + 1.5 : 0), a], [b, b + RUN]] as const) for (const way of [-1, 1]) {
    const own = rails.filter((o) => Math.sign(o.side) === way && o.s > from && o.s < to).sort((c, d) => c.s - d.s); if (!own.length) continue;
    const out = (s: number) => { const k = own.findIndex((o) => o.s >= s), q = own[Math.max(0, k)]!, l = own[k < 0 ? own.length - 1 : Math.max(0, k - 1)]!, c = k < 0 ? own.at(-1)! : q; return c.s === l.s ? c.side : l.side + ((c.side - l.side) * (s - l.s)) / (c.s - l.s); };
    show(along(stage, from, to, 2, (s) => { const c = s > own.at(-1)!.s || s < own[0]!.s ? (Math.abs(s - a) < 3 || Math.abs(s - b) < 3 ? way * RAIL : out(s)) : out(s), i = -way * 0.045; return [[c, 0.78], [c + i, 0.72], [c, 0.62], [c + i, 0.52], [c, 0.44], [c - i * 0.3, 0.44], [c - i * 0.3, 0.78]]; }), zinc);
  }
  // And those that stand alone, as long as the land drops away: one piece goes on into the next.
  if (stage.guard) for (const way of [-1, 1]) { const own = rails.filter((o) => Math.sign(o.side) === way).sort((c, d) => c.s - d.s), half = LOW.long / 2; for (let k = 0, n = 0; k < own.length; k = n) { n = k + 1; while (n < own.length && own[n]!.s - own[n - 1]!.s < LOW.long + 0.1 && n - k < 30) n++; const c = own[k]!.side, i = -way * 0.045, y = LOW.high, from = own[k]!.s - half, to = own[n - 1]!.s + half, lift = (s: number) => { const p = road.pointAt(s, c); return stage.ground.height(p.x, p.z) - level(s); }; show(along(stage, from, to, 2, (s) => [[c, y], [c + i, y - 0.06], [c, y - 0.16], [c + i, y - 0.26], [c, y - 0.34], [c - i * 0.3, y - 0.34], [c - i * 0.3, y]].map(([a, b]) => [a!, b! + lift(s)] as const)), zinc); } }
  return root;
}
