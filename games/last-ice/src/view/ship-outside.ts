import { BufferAttribute, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, Mesh, TorusGeometry, TubeGeometry, CatmullRomCurve3, Vector3 } from 'three';
import type { V3 } from '../sim/solid';
import type { Batch } from './kit';
import { boats } from './ship-outside-boats';
import { crane } from './ship-outside-crane';
import { house } from './ship-outside-house';
import { frame, ShipBatch, Spot } from './ship-outside-parts';
import { LAMPS_EVERY, Paint, Signs } from './ship-outside-paint';
import type { Stage } from './stage';

/** Half of the bow's outline at the deck, from the side to the stem. It covers the steps that she collides with, and rounds them off. */
const BOW: [number, number][] = [[9.03, 0], [9.03, -0.3], [8.96, -0.62], ...Array.from({ length: 12 }, (_, n): [number, number] => { const z = 1.2 + n * 0.64; return [9.55 - 0.909 * z + 0.1 * Math.sin((n / 11) * Math.PI), -z]; }), [1.42, -9], [1.05, -9.1], [0.55, -9.17], [0, -9.2]];
/** How far the plates fall back below the deck: the bow of an icebreaker leans over the ice. */
const lean = (y: number, z: number) => 0.42 * Math.pow(Math.max(0, 1 - y / 9), 1.5) * Math.min(1, -z / 3);
const bowAt = (n: number, y: number): V3 => { const [x, z] = BOW[n]!, d = lean(y, z), k = Math.min(1, x / 1.5); return [x - d * 0.74 * k, y, z + d * (0.67 + 0.33 * (1 - k))]; };

/** The outside of the icebreaker: hull, deck, crane, bridge building, boats and lamps. `hull` is the bare steel of the level, seen from outside. */
export function shipOutside(stage: Stage, hull: BufferGeometry) {
  const first = stage.scene.children.length, paint = new Paint(stage), signs = new Signs(paint), { game } = stage, { steel, dark, white, yellow, red } = paint;
  const skin = split(hull); stage.add(new Mesh(skin.hull, paint.hull)); stage.add(new Mesh(skin.deck, paint.deck)); stage.add(new Mesh(skin.house, paint.house));
  bow(stage, paint);

  const low = new ShipBatch(), high = new ShipBatch(), rig = new ShipBatch(), trim = new ShipBatch();
  // Along the deck's edge: a rubbing bar outside, a low waterway bar inside.
  for (const s of [-1, 1]) {
    low.box(red, [0.12, 0.2, 76], [s * 9.05, 8.82, 38]).box(dark, [0.1, 0.05, 76], [s * 8.94, 9.02, 38]).box(red, [0.07, 0.12, 76], [s * 9.02, 3.75, 38]);
    for (let n = 1; n + 1 < BOW.length; n++) { const p = (k: number, y: number, inn = 0): V3 => { const q = bowAt(k, y); return [s * Math.max(0, q[0] - inn * 0.7), y, q[2] + inn * 0.7]; }; low.beam(red, p(n, 8.82), p(n + 1, 8.82), 0.16, 0.2).beam(dark, p(n, 9.02, 0.12), p(n + 1, 9.02, 0.12), 0.1, 0.05); }
    // Scuppers, portholes, outlets, and bitts sunk into the side.
    for (let z = 0; z < 76; z += 7) { if (!z) continue; low.box(dark, [0.03, 0.14, 0.5], [s * 9.01, 8.52, z]); new Spot(low, paint, [s * 9, 8.52, z], s * Math.PI / 2).put(red, frame(0.5, 0.14, 0.05, 0.07, 0.05)); }
    for (let z = 3; z < 74; z += 6) new Spot(low, paint, [s * 9, 5.4, z], s * Math.PI / 2).porthole(z % 4 === 1 ? 0 : z % 5 ? 7 : 3, red, 0.24);
    for (const z of [9, 28, 47, 66]) low.rod(steel, [s * 8.98, 3.9, z], [s * 9.13, 3.86, z], 0.16, 14).rod(dark, [s * 9.12, 3.86, z], [s * 9.14, 3.86, z], 0.125, 14);
    for (const z of [19.5, 40, 58]) { const p = new Spot(low, paint, [s * 9, 6.9, z], s * Math.PI / 2); p.put(red, frame(0.9, 0.7, 0.09, 0.08, 0.2)).put(dark, frame(0.9, 0.7, 0, 0.012, 0.2)).rod(steel, [0, -0.3, 0.06], [0, 0.3, 0.06], 0.1, 12).rod(steel, [-0.2, 0, 0.1], [0.2, 0, 0.1], 0.05, 8); }
    // Name, draught marks, load line, tug marks.
    const mark = (g: BufferGeometry, y: number, z: number) => low.put(signs.material, g, new Matrix4().makeRotationY(s * Math.PI / 2).setPosition(s * 9.012, y, z));
    mark(signs.words('IRON TIDE', 1.75, 12, '#e2ddd0', 100), 7.15, 29.6);
    for (const z of [2.2, 74.6]) mark(draught(signs), 4.1, z); mark(signs.sheet(1, 0.9, 80, (x, w, h) => { x.strokeStyle = '#ddd8ca'; x.lineWidth = 5; x.beginPath(); x.arc(w / 2, h / 2, h * 0.36, 0, 7); x.moveTo(2, h / 2); x.lineTo(w - 2, h / 2); x.stroke(); }), 3.1, 38);
    for (const z of [14, 52]) mark(signs.sheet(0.7, 0.8, 80, (x, w, h) => { x.fillStyle = '#ddd8ca'; x.fillRect(w * 0.36, 0, w * 0.28, h * 0.5); x.beginPath(); x.moveTo(0, h * 0.45); x.lineTo(w, h * 0.45); x.lineTo(w / 2, h); x.fill(); }), 4.6, z);
    anchor(new Spot(low, paint, [s * 5.42, 5.9, -4.42], Math.atan2(s, -0.909)));
    for (const [n, y] of [[7, 7.7], [9, 7.7]] as const) new Spot(low, paint, [s * bowAt(n, y)[0], y, bowAt(n, y)[2]], Math.atan2(s, -0.909)).porthole(n === 7 ? 0 : 7, red, 0.24);
    // A rail only where nobody has to cross: beside and behind the bridge building.
    low.railing(white, [[s * 8.9, 9.03, 46.4], [s * 8.9, 9.03, 75.85], [s * 2.2, 9.03, 75.85]], 1.05, 2);
  }
  // Stem bar and ice knife.
  for (let y = 0; y < 8.6; y += 1.5) { const p = bowAt(BOW.length - 1, y), q = bowAt(BOW.length - 1, Math.min(8.8, y + 1.5)); low.beam(y < 2 ? dark : red, p, q, 0.3, 0.12); }
  // Stern: name, port, door for the tow line, plate for the propeller warning.
  const stern = new Spot(low, paint, [0, 0, 76], 0); stern.put(signs.material, signs.words('IRON TIDE', 1.05, 6.6), [0, 6.6, 0.012]).put(signs.material, signs.words('NASSAU', 0.5, 2.6), [0, 5.65, 0.012]); for (const x of [-6.4, 6.4]) stern.put(red, frame(1.3, 0.8, 0.12, 0.1, 0.3), [x, 7.6, 0]).put(dark, frame(1.3, 0.8, 0, 0.015, 0.3), [x, 7.6, 0]);
  stern.box(red, [18.1, 0.2, 0.12], [0, 8.82, 0.05]).box(dark, [18, 0.05, 0.1], [0, 9.02, -0.06]);

  deck(paint, low); crane(stage, paint, signs, rig, trim); house(stage, paint, signs, high, trim); boats(paint, signs, high);

  // Foremast: braces, ladder and lamps on the column, all below the platform.
  for (const x of [-1, 1]) { high.girder(steel, [x * 0.4, 12.75, 6], [x * 2.2, 14.35, 6], 0.18); high.girder(steel, [x * 1.7, 14.3, 3.55], [x * 1.7, 14.3, 8.45], 0.22); high.beam(steel, [x * 0.4, 9.03, 5.6], [x * 0.4, 14.4, 5.6], 0.07).beam(steel, [x * 0.4, 9.03, 6.4], [x * 0.4, 14.4, 6.4], 0.07); }
  for (const z of [-1, 1]) high.girder(steel, [0, 12.75, 6 + z * 0.4], [0, 14.35, 6 + z * 2.1], 0.18);
  trim.ladder(steel, [0, 9.05, 6.4], 5.2, 0).box(steel, [1.15, 0.05, 1.15], [0, 9.025, 6]).bolts(steel, [-0.5, 9.05, 5.5], [0.5, 9.05, 5.5], 4, [0, 1, 0]).pipe(dark, [[0.44, 9.1, 5.8], [0.44, 14.2, 5.8]], 0.025, 0.1, 6);
  for (const x of [-2.5, 2.5]) high.box(yellow, [0.04, 0.16, 5], [x * 1.005, 14.68, 6]);

  // Lamps. The real lights hang well away from walls and from where she stands, so white fur keeps its shades.
  const bulb = stage.bulbs, warm = 0xffd29a, flood = (at: V3, turn: number, out?: number) => new Spot(trim, paint, at, turn).flood(bulb, out);
  for (const x of [-1, 1]) { flood([x * 8.22, 16.5, 9.8], -x * Math.PI / 2); stage.lamp([x * 6.8, 15.8, 10.4], warm, 17); flood([x * 6.3, 16.25, 46], Math.PI, 0.4); stage.lamp([x * 6.6, 17.2, 43.4], warm, 12); flood([x * 1.6, 25.3, 26], 0, 0.1); stage.lamp([x * 8.6, 12.2, 64.2], warm, 9); }
  flood([0, 14.4, 3.52], Math.PI, 0.2); stage.lamp([0, 13.4, 1.9], warm, 9); flood([0, 20.68, 45.5], Math.PI, 0.1); stage.lamp([0, 20.6, 43.4], warm, 8); stage.lamp([0, 12.2, 74], warm, 9);
  for (const s of [-1, 1]) { flood([s * 5.3, 8.6, -4.75], Math.atan2(s, -0.909), 0.35); stage.lamp([s * 8.4, 7.6, -7.2], warm, 13); }

  for (const s of [-1, 1]) for (let z = 5.5; z < 76; z += LAMPS_EVERY) new Spot(low, paint, [s * 9, 8.55, z], s * Math.PI / 2).box(dark, [0.36, 0.1, 0.2], [0, 0, 0.12]).box(bulb, [0.28, 0.02, 0.12], [0, -0.055, 0.13]);

  signs.wear();
  // Only big parts throw shadows: those of rails, frames and rivets would cost much and show nothing.
  stage.scene.add(low.build(false), trim.build(false), high.build(), rig.build());
  for (const o of stage.scene.children.slice(first)) o.name = 'ship-outside';
  let k = 1;
  stage.each(({ effects, seconds, time }) => {
    k += ((game.powerOff ? 0 : 1) - k) * (1 - Math.exp(-seconds * 4)); paint.light(k, time);
    // Exhaust, blown over the starboard side: the farther away, the thinner.
    if (!game.powerOff && Math.random() < 0.3) { const far = Math.random() ** 1.4; effects.mist([far * 11 + (Math.random() - 0.5) * (1 + far * 2), 28.4 + far * 3, 63.4 + (Math.random() - 0.5) * (1.5 + far * 3)]); }
  });
}

/** Hull, deck and bridge building get their own paint. The steps of the bow and the bottom are left out: other plates cover them. */
function split(all: BufferGeometry): Record<'hull' | 'deck' | 'house', BufferGeometry> {
  const p = all.attributes.position!, n = all.attributes.normal!, index = all.index!, to = { hull: [] as number[], deck: [] as number[], house: [] as number[] };
  for (let k = 0; k < index.count; k += 3) {
    const t = [0, 1, 2].map((q) => index.getX(k + q)), mid = (get: (v: number) => number) => t.reduce((sum, v) => sum + get(v), 0) / 3, y = mid((v) => p.getY(v)), z = mid((v) => p.getZ(v));
    if (z < 0 || y < -0.9) continue;
    (y > 9.01 ? to.house : n.getY(t[0]!) > 0.5 ? to.deck : to.hull).push(...t);
  }
  const part = (list: number[]) => { const g = new BufferGeometry(), at = new Map<number, number>(), P: number[] = [], N: number[] = [], I = list.map((v) => { let k = at.get(v); if (k === undefined) { at.set(v, k = P.length / 3); P.push(p.getX(v), p.getY(v), p.getZ(v)); N.push(n.getX(v), n.getY(v), n.getZ(v)); } return k; }); g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setAttribute('normal', new Float32BufferAttribute(N, 3)); g.setIndex(I); return g; };
  return { hull: part(to.hull), deck: part(to.deck), house: part(to.house) };
}

/** The slanting plates of the bow and the deck on them. */
function bow(stage: Stage, paint: Paint) {
  const rows = [-1, 0, 1.2, 2.4, 3.8, 5.2, 6.8, 8, 9.005], points: number[] = [], index: number[] = [], line = [...BOW.keys()].map((n) => [1, n] as const).concat([...BOW.keys()].slice(0, -1).reverse().map((n) => [-1, n] as never)) as [number, number][];
  for (const [s, n] of line) for (const y of rows) { const q = bowAt(n, y); points.push(s * q[0], y, q[2]); }
  for (let n = 0; n + 1 < line.length; n++) for (let k = 0; k + 1 < rows.length; k++) { const a = n * rows.length + k, b = a + rows.length; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const side = new BufferGeometry(); side.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); side.setIndex(index); side.computeVertexNormals(); stage.add(new Mesh(side, paint.hull));
  const top: number[] = [], faces: number[] = []; for (const [x, z] of BOW) top.push(-x, 9.004, z, x, 9.004, z); for (let n = 0; n + 1 < BOW.length; n++) { const a = n * 2; faces.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const deck = new BufferGeometry(); deck.setAttribute('position', new Float32BufferAttribute(top, 3)); deck.setIndex(faces); deck.computeVertexNormals(); stage.add(new Mesh(deck, paint.deck));
}

/** Metres of draught, painted on bow and stern. */
const draught = (signs: Signs) => signs.once('draught', () => signs.sheet(0.5, 5.6, 80, (x, w, h) => { x.fillStyle = '#ddd8ca'; x.font = '700 26px "Arial Narrow", sans-serif'; x.textAlign = 'center'; for (let n = 0; n < 14; n++) { const y = h - 8 - n * 32; x.fillText(n % 5 ? String((n % 5) * 2) : `${8 + n / 5}M`, w / 2, y); } }));

/** A stockless anchor drawn up into its pocket. The spot lies on the bow's plate. */
function anchor(o: Spot) {
  const { red, dark, chain } = o.paint, tip = new Matrix4();
  o.put(red, frame(1.75, 1.9, 0.16, 0.16, 0.45)).put(dark, frame(1.75, 1.9, 0, 0.03, 0.45)).put(red, new TorusGeometry(0.33, 0.1, 8, 20), [0, 0.55, 0.08]);
  o.beam(chain, [0, 0.6, 0.16], [0, -0.62, 0.2], 0.22, 0.17).box(chain, [1.05, 0.3, 0.34], [0, -0.68, 0.2]);
  for (const s of [-1, 1]) o.beam(chain, [s * 0.46, -0.68, 0.24], [s * 0.6, 0.12, 0.3], 0.26, 0.12).put(chain, new CylinderGeometry(0.02, 0.2, 0.36, 4), [s * 0.63, 0.28, 0.31], tip.makeRotationZ(-s * 0.17));
}

/** What lies flat on the deck, or lines the hatch: she walks over all of it. */
function deck(paint: Paint, b: Batch) {
  const { steel, dark, yellow, chain, white } = paint;
  // Hatch: a low rim, guide rails and rungs in the opening.
  for (const s of [-1, 1]) { b.box(steel, [0.3, 0.05, 10.6], [s * 4.15, 9.025, 27]).box(steel, [8.6, 0.05, 0.3], [0, 9.025, 27 + s * 5.15]); b.bolts(steel, [s * 4.2, 9.05, 22.2], [s * 4.2, 9.05, 31.8], 16, [0, 1, 0], 0.03); for (const z of [23.5, 27, 30.5]) b.box(yellow, [0.09, 0.95, 0.22], [s * 3.97, 8.5, z]); for (const x of [-2.4, 0, 2.4]) b.box(yellow, [0.22, 0.95, 0.09], [x, 8.5, 27 + s * 4.97]); }
  // Lashing pots in rows, with a bar across.
  const pots: [number, number][] = []; for (let z = 11.5; z < 45; z += 3) for (const x of [-4.4, -1.5, 1.5, 4.4, 8.3]) if ((Math.abs(x) > 4.3 || z < 21 || z > 33) && !(z > 38.5 && x < 0) && !(z > 16 && z < 20 && Math.abs(x) < 4)) pots.push([x, z]);
  for (const [x, z] of pots) { b.put(steel, new TorusGeometry(0.13, 0.022, 4, 14), new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, 9.01, z)).put(dark, new CylinderGeometry(0.12, 0.12, 0.01, 12), new Matrix4().makeTranslation(x, 9.004, z)).box(steel, [0.24, 0.02, 0.03], [x, 9.014, z]); }
  // Manholes and sounding caps.
  for (const [x, z] of [[-6.8, 12.4], [6.7, 20.5], [2.4, 9.4], [6.8, 37.5], [-7.9, 50], [7.9, 60], [4.5, 73]] as const) { b.put(steel, new CylinderGeometry(0.36, 0.36, 0.035, 20), new Matrix4().makeScale(1, 1, 1.35).setPosition(x, 9.018, z)); for (let k = 0; k < 10; k++) { const a = k * 0.628; b.put(dark, new CylinderGeometry(0.024, 0.024, 0.05, 6), new Matrix4().makeTranslation(x + Math.cos(a) * 0.3, 9.03, z + Math.sin(a) * 0.42)); } }
  // Pipes and cables laid along the edge under flat straps.
  for (const [x, r] of [[8.55, 0.028], [8.45, 0.028], [8.33, 0.02]] as const) b.rod(steel, [x, 9.03, 17], [x, 9.03, 45.5], r, 6); for (let z = 18; z < 45; z += 2.2) b.box(steel, [0.4, 0.02, 0.05], [8.45, 9.05, z]);
  // Anchor chains from their pipes to the lockers, sunk in a channel.
  for (const s of [-1, 1]) {
    const from = new Vector3(s * 3.5, 9.03, -4.4), to = new Vector3(s * 1.6, 9.03, 1.6), d = to.clone().sub(from), n = 34, turn = Math.atan2(d.x, d.z);
    b.put(dark, new CylinderGeometry(0.34, 0.34, 0.02, 18), new Matrix4().makeTranslation(...from.toArray())).put(steel, new TorusGeometry(0.36, 0.05, 6, 20), new Matrix4().makeRotationX(Math.PI / 2).setPosition(from.x, 9.01, from.z)).put(dark, new CylinderGeometry(0.26, 0.26, 0.02, 16), new Matrix4().makeTranslation(...to.toArray())).put(steel, new TorusGeometry(0.28, 0.05, 6, 18), new Matrix4().makeRotationX(Math.PI / 2).setPosition(to.x, 9.01, to.z));
    for (let k = 0; k <= n; k++) { const at = from.clone().lerp(to, k / n), m = new Matrix4().makeRotationY(turn).multiply(new Matrix4().makeRotationZ(k % 2 ? 0.5 : -0.5)).multiply(new Matrix4().makeRotationX(Math.PI / 2)).multiply(new Matrix4().makeScale(0.68, 1.25, 1)).setPosition(at.x, 9.02, at.z); b.put(chain, new TorusGeometry(0.095, 0.03, 5, 10), m); }
  }
  // Mooring ropes in flat coils.
  for (const [x, z, r, turns] of [[-4.6, -1.8, 0.62, 7], [5, -0.6, 0.7, 8], [5.9, 14, 0.55, 6], [-6.2, 35, 0.66, 7], [5.6, 73.6, 0.7, 8], [-5.8, 74, 0.6, 7]] as const) { const p: Vector3[] = []; for (let k = 0; k <= turns * 12; k++) { const a = k * 0.5236, q = 0.12 + ((r - 0.12) * k) / (turns * 12); p.push(new Vector3(x + Math.cos(a) * q, 9.03, z + Math.sin(a) * q)); } p.push(new Vector3(x + r + 0.3, 9.03, z + 0.5), new Vector3(x + r + 1, 9.03, z + 0.7)); b.put(white, new TubeGeometry(new CatmullRomCurve3(p), turns * 24, 0.036, 5)); }
}
