import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh } from 'three';
import type { V3 } from '../sim/solid';
import { boats } from './ship-outside-boats';
import { crane } from './ship-outside-crane';
import { deck } from './ship-outside-deck';
import { house } from './ship-outside-house';
import { plating, skin, spotAt, trimHull } from './ship-outside-hull';
import { Icicles, meeting } from './ship-outside-ice';
import { life, shafts } from './ship-outside-life';
import { foremast } from './ship-outside-mast';
import { frame, ShipBatch, Spot } from './ship-outside-parts';
import { Paint, Signs } from './ship-outside-paint';
import { LAMPS_EVERY } from './ship-outside-shaders';
import type { Stage } from './stage';

/** The outside of the icebreaker: hull, deck, crane, bridge building, boats and lamps. `bare` is the steel of the level, seen from outside. */
export function shipOutside(stage: Stage, bare: BufferGeometry) {
  const first = stage.scene.children.length, paint = new Paint(stage), signs = new Signs(), drops = paint.drops = new Icicles(), { game } = stage, { steel, dark, white, red } = paint;
  stage.gone.push(() => paint.grime.map.dispose());
  const low = new ShipBatch(), high = new ShipBatch(), rig = new ShipBatch(), trim = new ShipBatch(), frost = new ShipBatch();
  const parts = split(bare); stage.add(new Mesh(parts.rim, red)); stage.add(new Mesh(parts.house, paint.house)); plating(stage, paint); trimHull(paint, low);
  for (const s of [-1, 1]) {
    const at = (z: number, y: number, out = 0) => spotAt(low, paint, z, y, s, out);
    // Scuppers, portholes, outlets, sea chests, and bitts sunk into the side.
    for (let z = 7; z < 76; z += 7) at(z, 8.48).put(dark, frame(0.5, 0.14, 0, 0.02, 0.05)).put(red, frame(0.5, 0.14, 0.05, 0.07, 0.05)).box(red, [0.62, 0.02, 0.13], [0, 0.13, 0.06]);
    for (let z = 3; z < 74; z += 6) at(z, 5.4).porthole(z % 4 === 1 ? 0 : z % 5 ? 7 : 3, red, 0.24);
    for (const z of [9, 28, 47, 66]) { const o = at(z, 4.14); o.put(red, frame(0.34, 0.34, 0.09, 0.04, 0.16), [0, 0, -0.01]).rod(steel, [0, 0, -0.02], [0, -0.04, 0.12], 0.15, 18).rod(dark, [0, -0.038, 0.115], [0, -0.04, 0.123], 0.12, 18); for (let k = 0; k < 8; k++) { const a = k * 0.785; o.rod(steel, [Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0.03], [Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0.05], 0.018, 6); } }
    for (const z of [19.5, 40, 58]) at(z, 7.35).put(red, frame(0.9, 0.7, 0.1, 0.09, 0.2)).put(dark, frame(0.9, 0.7, 0, 0.012, 0.2)).rod(steel, [0, -0.3, 0.05], [0, 0.3, 0.05], 0.09, 14).rod(steel, [-0.2, 0, 0.08], [0.2, 0, 0.08], 0.045, 10).rod(steel, [0, 0.24, 0.05], [0, 0.3, 0.05], 0.12, 14);
    for (const z of [23.5, 61.5]) { const o = at(z, 1.75); o.put(red, frame(1.3, 0.75, 0.08, 0.05, 0.08)).put(dark, frame(1.3, 0.75, 0, 0.01, 0.08)); for (let x = -0.56; x < 0.6; x += 0.112) o.box(steel, [0.03, 0.75, 0.05], [x, 0, 0.03]); low.bolts(steel, o.to([-0.62, 0.42, 0.05]), o.to([0.62, 0.42, 0.05]), 9, o.to([0, 0, 1]).map((v, n) => v - o.to([0, 0, 0])[n]!) as V3, 0.022); }
    // Zinc anodes, a welded pilot ladder of recessed rungs, vents of the ballast tanks.
    for (const z of [4.6, 13.2, 34, 52, 70.6]) at(z, 2.72).put(steel, frame(0.42, 0.13, 0, 0.055, 0.05)).box(steel, [0.62, 0.04, 0.018], [0, 0, 0.012]);
    for (let y = 4.4; y < 8.5; y += 0.32) at(36.2, y).rod(steel, [-0.2, 0, 0.09], [0.2, 0, 0.09], 0.014, 7).rod(steel, [-0.2, 0, 0], [-0.2, 0, 0.09], 0.014, 6).rod(steel, [0.2, 0, 0], [0.2, 0, 0.09], 0.014, 6);
    for (const z of [16.4, 31, 44.5, 63]) at(z, 7.1).put(red, frame(0.16, 0.16, 0.04, 0.12, 0.07)).put(dark, frame(0.16, 0.16, 0, 0.02, 0.07));
    // Name, draught marks, load line, tug marks.
    const mark = (g: BufferGeometry, y: number, z: number) => low.put(signs.material, g, new Matrix4().makeRotationY(s * Math.PI / 2).setPosition(s * 9.042, y, z));
    mark(signs.words('IRON TIDE', 1.75, 12, '#d6d1c4', 100), 7.6, 29.6);
    for (const z of [2.2, 74.4]) mark(draught(signs), 4.1, z); mark(signs.sheet(1, 0.9, 80, (x, w, h) => { x.strokeStyle = '#ddd8ca'; x.lineWidth = 5; x.beginPath(); x.arc(w / 2, h / 2, h * 0.36, 0, 7); x.moveTo(2, h / 2); x.lineTo(w - 2, h / 2); x.stroke(); }), 3.1, 38);
    for (const z of [14, 52]) mark(signs.sheet(0.7, 0.8, 80, (x, w, h) => { x.fillStyle = '#ddd8ca'; x.fillRect(w * 0.36, 0, w * 0.28, h * 0.5); x.beginPath(); x.moveTo(0, h * 0.45); x.lineTo(w, h * 0.45); x.lineTo(w / 2, h); x.fill(); }), 4.75, z);
    for (const [z, y] of [[-7.9, 7.75], [-1.6, 7.6]] as const) at(z, y).porthole(z < -5 ? 0 : 7, red, 0.24);
    // The name on her bow, between anchor and stem line.
    at(-1.9, 5.35).put(signs.material, signs.words('IRON TIDE', 0.62, 3.4, '#d6d1c4', 100), [0, 0, 0.06]);
    // A rail only where nobody has to cross: beside and behind the bridge building.
    low.railing(white, [[s * 8.8, 9.03, 46.4], [s * 8.8, 9.03, 75.2], [s * 8.2, 9.03, 75.8], [s * 2.2, 9.03, 75.8]], 1.05, 2); drops.hang([s * 8.8, 10.05, 46.4], [s * 8.8, 10.05, 75.2], 0.22, 6);
  }
  // Stern: name, port, door for the tow line.
  const stern = new Spot(low, paint, [0, 0, 76.04], 0); stern.put(signs.material, signs.words('IRON TIDE', 1.05, 6.6), [0, 6.6, 0.04]).put(signs.material, signs.words('NASSAU', 0.5, 2.6), [0, 5.65, 0.04]); for (const x of [-6.4, 6.4]) stern.put(red, frame(1.3, 0.8, 0.12, 0.1, 0.3), [x, 7.6, 0]).put(dark, frame(1.3, 0.8, 0, 0.015, 0.3), [x, 7.6, 0]);

  deck(paint, low); crane(stage, paint, signs, rig, trim); house(stage, paint, signs, high, trim); boats(paint, signs, high); foremast(stage, paint, signs, high, trim); meeting(paint, frost, drops);

  // Lamps. The real lights hang well away from walls and from where she stands, so white fur keeps its shades.
  const bulb = stage.bulbs, warm = 0xffd29a, flood = (at: V3, turn: number, out?: number) => new Spot(trim, paint, at, turn).flood(bulb, out);
  for (const x of [-1, 1]) { flood([x * 8.2, 16.5, 9.8], -x * Math.PI / 2); stage.lamp([x * 6.8, 15.8, 10.4], warm, 17); flood([x * 6.3, 16.25, 46], Math.PI, 0.4); stage.lamp([x * 6.6, 17.2, 43.4], warm, 12); flood([x * 1.6, 25.3, 26], 0, 0.1); stage.lamp([x * 8.6, 12.2, 64.2], warm, 9); }
  flood([0, 14.3, 3.45], Math.PI, 0.2); stage.lamp([0, 13.4, 1.9], warm, 9); flood([0, 20.68, 45.5], Math.PI, 0.1); stage.lamp([0, 20.6, 43.4], warm, 8); stage.lamp([0, 12.2, 74], warm, 9);
  for (const s of [-1, 1]) { spotAt(trim, paint, -3.1, 8.3, s).flood(bulb, 0.35); stage.lamp(skin(-4, 7.6, s, 2.6), warm, 13); }
  for (const s of [-1, 1]) for (let z = 5.5; z < 76; z += LAMPS_EVERY) spotAt(low, paint, z, 8.5, s).box(dark, [0.36, 0.1, 0.2], [0, 0, 0.12]).box(steel, [0.42, 0.02, 0.24], [0, 0.06, 0.13]).box(bulb, [0.28, 0.02, 0.12], [0, -0.055, 0.13]);
  shafts(stage, [...[-1, 1].flatMap((x) => [{ at: [x * 7.8, 16.4, 9.8], to: [x * 5.6, 14, 10.2], long: 6 }, { at: [x * 6.3, 16.15, 45.4], to: [x * 6.2, 14, 43.4], long: 5 }, { at: skin(-3.1, 8.2, x, 0.5), to: skin(-3.1, 6, x, 2.4), long: 5 }, { at: [x * 7.45, 12.8, 64.2], to: [x * 8.6, 11, 64.2], long: 3 }] as { at: V3; to: V3; long: number }[]), { at: [0, 14.2, 3.1], to: [0, 12.2, 1.5], long: 4 }]);
  // Battery lamps for the time without power: few, small and red.
  for (const [x, y, z, turn] of [[3.9, 11.62, 45.99, Math.PI], [-6.4, 12.6, 45.99, Math.PI], [0, 13.5, 5.59, Math.PI], [-7.01, 11.5, 51.6, -Math.PI / 2], [7.01, 11.5, 51.6, Math.PI / 2], [7.01, 11.5, 65.4, Math.PI / 2], [0, 11.6, 70.01, 0]] as const) { const o = new Spot(trim, paint, [x, y, z], turn); o.box(dark, [0.3, 0.12, 0.07], [0.3, 0, 0.035]).box(paint.spare, [0.24, 0.07, 0.03], [0.3, 0, 0.07]); stage.lamp(o.to([0.3, -0.4, 1.4]), 0xff8a58, 4.5, () => (game.powerOff ? 1 : 0)); }

  signs.wear(); paint.grime.map.needsUpdate = true; drops.build(stage, paint.clear);
  // Only big parts throw shadows: those of rails, frames and rivets would cost much and show nothing.
  stage.scene.add(low.build(false), trim.build(false), high.build(), rig.build(), frost.build());
  life(stage, paint);
  for (const o of stage.scene.children.slice(first)) o.name = 'ship-outside';
  let k = 1;
  stage.each(({ seconds, time }) => { k += ((game.powerOff ? 0 : 1) - k) * (1 - Math.exp(-seconds * 4)); paint.light(k, time); });
}

/** The bridge building and the hatch's rim get their own paint. Her sides and the deck are left out: other plates cover them. */
function split(all: BufferGeometry): Record<'rim' | 'house', BufferGeometry> {
  const p = all.attributes.position!, n = all.attributes.normal!, index = all.index!, to = { rim: [] as number[], house: [] as number[] };
  for (let k = 0; k < index.count; k += 3) {
    const t = [0, 1, 2].map((q) => index.getX(k + q)), mid = (get: (v: number) => number) => t.reduce((sum, v) => sum + get(v), 0) / 3, y = mid((v) => p.getY(v)), x = Math.abs(mid((v) => p.getX(v))), z = mid((v) => p.getZ(v));
    if (y > 9.01) to.house.push(...t); else if (x < 4.1 && z > 21 && z < 33 && y < 8.99) to.rim.push(...t);
  }
  const part = (list: number[]) => { const g = new BufferGeometry(), at = new Map<number, number>(), P: number[] = [], N: number[] = [], I = list.map((v) => { let k = at.get(v); if (k === undefined) { at.set(v, k = P.length / 3); P.push(p.getX(v), p.getY(v), p.getZ(v)); N.push(n.getX(v), n.getY(v), n.getZ(v)); } return k; }); g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setAttribute('normal', new Float32BufferAttribute(N, 3)); g.setIndex(I); return g; };
  return { rim: part(to.rim), house: part(to.house) };
}

/** Metres of draught, painted on bow and stern. */
const draught = (signs: Signs) => signs.once('draught', () => signs.sheet(0.5, 5.6, 80, (x, w, h) => { x.fillStyle = '#ddd8ca'; x.font = '700 26px "Arial Narrow", sans-serif'; x.textAlign = 'center'; for (let n = 0; n < 14; n++) { const y = h - 8 - n * 32; x.fillText(n % 5 ? String((n % 5) * 2) : `${8 + n / 5}M`, w / 2, y); } }));
