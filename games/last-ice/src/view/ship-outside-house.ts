import { BufferGeometry, CapsuleGeometry, CylinderGeometry, Group, Matrix4, PlaneGeometry, SphereGeometry, TorusGeometry, type Material } from 'three';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { cap, lip } from './ship-outside-ice';
import { frame, Spot } from './ship-outside-parts';
import { room, type Paint, type Signs } from './ship-outside-paint';
import type { Stage } from './stage';

type Side = 'front' | 'back' | 'left' | 'right';
const X90 = new Matrix4().makeRotationX(Math.PI / 2), Z90 = new Matrix4().makeRotationZ(Math.PI / 2);

/** The bridge building: x +-7, y 9..21, z 46..70. Nothing on its walls sticks out by more than a hand where she can walk. */
export function house(stage: Stage, paint: Paint, signs: Signs, b: Batch, trim: Batch) {
  const { white, steel, dark, red, glass, yellow } = paint, bulb = stage.bulbs, { snow } = paint, drops = paint.drops!;
  /** `u` is the place along the wall: X on the front and back, Z on the sides. */
  const on = (side: Side, u: number, y: number) => new Spot(trim, paint, side === 'front' ? [u, y, 46] : side === 'back' ? [u, y, 70] : [side === 'left' ? -7 : 7, y, u], side === 'front' ? Math.PI : side === 'back' ? 0 : side === 'left' ? -Math.PI / 2 : Math.PI / 2);
  const sides = ['left', 'right'] as const; let seed = 3; const pick = () => { seed = (seed * 16807) % 2147483647; const r = seed % 100; return r < 26 ? 7 : r % 5; };

  // Deck lines: a gutter and a weld strip around the building, broken by the balcony.
  for (const y of [12, 14.6, 17]) {
    for (const x of [-7.05, 7.05]) b.box(white, [0.1, 0.13, 24.2], [x, y, 58]);
    b.box(white, [14.2, 0.13, 0.1], [0, y, 70.05]);
    if (y < 17) b.box(white, [14.2, 0.13, 0.1], [0, y, 45.95]); else for (const x of [-5.55, 5.55]) b.box(white, [3.1, 0.13, 0.1], [x, y, 45.95]);
  }
  for (const [x, z] of [[-7, 46], [7, 46], [-7, 70], [7, 70]] as const) b.rod(white, [x, 9, z], [x, 21, z], 0.09, 10);
  // The roof stands out over the walls, with a gutter and a white fascia.
  b.block(white, [-7.6, 20.72, 45.35], [7.6, 21.02, 46]).block(white, [-7.6, 20.72, 70], [7.6, 21.02, 70.5]); for (const x of [-7.3, 7.3]) b.block(white, [x - 0.3, 20.72, 46], [x + 0.3, 21.02, 70]);
  b.beam(steel, [-7.6, 20.98, 45.33], [7.6, 20.98, 45.33], 0.07); for (const x of [-7.62, 7.62]) b.beam(steel, [x, 20.98, 45.33], [x, 20.98, 70.5], 0.07);
  for (let x = -6.6; x <= 6.7; x += 1.65) b.box(white, [0.05, 0.22, 0.6], [x, 20.62, 45.7]);

  // Front: portholes, two rows of windows, the bridge.
  for (const x of [1.9, 5.9]) on('front', x, 10.8).porthole(pick()); on('front', 3.9, 9).door(white, 1); on('front', 3.9, 11.55).lamp(bulb);
  for (const x of [-5.7, -3.8, -1.9, 0, 1.9, 3.8, 5.7]) on('front', x, 13.25).window(1, 0.95, Math.abs(x) < 1 ? 1 : pick());
  for (const x of [-5.9, 5.9]) on('front', x, 15.7).window(0.9, 0.85, pick());
  // Brackets carry the balcony.
  for (const x of [-3.4, -1.15, 1.15, 3.4]) { b.beam(white, [x, 16.5, 42.9], [x, 16.5, 46], 0.12, 0.22).beam(white, [x, 16.45, 43.1], [x, 14.75, 45.98], 0.12, 0.16).box(white, [0.3, 0.5, 0.08], [x, 14.8, 45.95]); }
  b.box(white, [8.06, 0.42, 0.06], [0, 16.79, 42.49]); for (const x of [-4.02, 4.02]) b.box(white, [0.06, 0.42, 3.5], [x, 16.79, 44.25]);
  for (const x of [-4, 4]) trim.pipe(steel, [[x * 0.97, 16.55, 44], [x * 0.97, 16.25, 44], [x * 0.97, 16.1, 45.92], [x * 0.7125, 15.6, 45.92], [x * 0.7125, 9.3, 45.92]], 0.035, 0.1, 6);
  // Bridge openings: heavy frames, and storm shutters folded up above them.
  for (const x of [-4.2, 4.2]) { const w = on('front', x, 19); w.put(white, frame(3.62, 1.62, 0.12, 0.1, 0.04)).put(dark, frame(3.6, 1.6, 0.03, 0.12, 0.03)); for (const k of [-1.2, 0, 1.2]) w.box(steel, [1.12, 0.56, 0.05], [k, 1.22, 0.1]).box(white, [0.96, 0.05, 0.03], [k, 1.22, 0.14]).rod(steel, [k - 0.45, 0.94, 0.09], [k + 0.45, 0.94, 0.09], 0.028, 6); w.box(steel, [3.8, 0.05, 0.14], [0, -0.93, 0.07]); }
  const gate = on('front', 0, 17); for (const x of [-1.6, 1.6]) gate.box(white, [0.2, 3.1, 0.12], [x, 1.55, 0.05]); gate.box(white, [3.4, 0.22, 0.12], [0, 3.12, 0.05]).box(steel, [3, 0.03, 0.12], [0, 0.015, 0.05]).put(signs.material, signs.words('BRIDGE', 0.17, 0.75, '#dfe7ea', 150, '#17324a'), [0, 3.12, 0.115]);
  for (const x of [-6.6, 6.6]) trim.pipe(steel, [[x, 20.7, 45.93], [x, 9.4, 45.93]], 0.045, 0.1, 8);
  on('front', -5.6, 11.4).louvre(1, 0.6);

  // Sides.
  for (const s of sides) {
    const out = s === 'left' ? -1 : 1;
    for (let z = 47.4; z < 69.5; z += 2.75) if (Math.abs(z - 50) > 0.9 && Math.abs(z - 66) > 0.9) on(s, z, 10.9).porthole(pick());
    for (const [z, n] of [[51.6, 1], [65.4, 0]] as const) { on(s, z, 9).door(white, n); on(s, z, 11.4).lamp(bulb); }
    for (let z = 47.3; z < 69.5; z += 1.95) on(s, z, 13.3).window(0.9, 0.85, pick());
    for (let z = 47.3; z < 53; z += 1.95) on(s, z, 15.8).window(0.8, 0.75, pick()); for (let z = 62.9; z < 69.5; z += 1.95) on(s, z, 15.8).window(0.8, 0.75, pick());
    // The bridge looks out all along the side.
    for (let z = 53.6; z < 63.9; z += 1.32) on(s, z, 19).window(1.14, 1.25, pick() === 7 ? 7 : 5 + (Math.round(z) % 2)); on(s, 47, 19).window(1.2, 1.25, 5); on(s, 66.8, 19.2).louvre(2.2, 1.1);
    // Storm rail, fire hose, pipes and cable tray.
    for (const [a, c] of [[46.4, 50.9], [52.3, 64.7], [66.1, 69.7]] as const) { const x = out * 7.1; b.rod(steel, [x, 10.05, a], [x, 10.05, c], 0.022, 6); for (let z = a + 0.1; z < c; z += 1.5) b.rod(steel, [out * 7, 10.05, z], [x, 10.05, z], 0.014, 5); }
    for (const z of [48.8, 63.4]) on(s, z, 9.75).box(red, [0.62, 0.72, 0.13], [0, 0, 0.065]).put(signs.material, signs.words('HOSE', 0.16, 0.44, '#f1ede2', 130), [0, 0.16, 0.135]).box(steel, [0.03, 0.12, 0.03], [0.24, -0.05, 0.14]).put(red, frame(0.56, 0.66, 0.02, 0.015, 0.03), [0, 0, 0.13]).box(red, [0.7, 0.02, 0.17], [0, 0.375, 0.07]).rod(steel, [-0.27, 0.2, 0.14], [-0.27, 0.28, 0.14], 0.012, 6).rod(steel, [-0.27, -0.28, 0.14], [-0.27, -0.2, 0.14], 0.012, 6).ledge(0, 0.39, 0.075, 0.68, 0.14, 0.11, 0.25).hang([-0.33, 0.36, 0.14], [0.33, 0.36, 0.14], 0.16, 10).drip([-0.25, -0.36, 0], 0.12, 0.5).drip([0.25, -0.36, 0], 0.12, 0.5), hydrant(on(s, z + 0.62, 9.55));
    for (const [z, r] of [[52.75, 0.06], [53, 0.035], [62.3, 0.07], [69.4, 0.05]] as const) { trim.pipe(z === 53 ? dark : steel, [[out * 7.08, 9.05, z], [out * 7.08, 20.7, z]], r, 0.1, 8); for (let y = 10; y < 20; y += 2) b.box(steel, [0.06, 0.05, r * 3.4], [out * 7.05, y, z]); }
    b.box(steel, [0.12, 0.04, 23], [out * 7.06, 12.35, 58]); for (let n = 0; n < 5; n++) for (let z = 46.6; z < 69; z += 1.9) b.cable(n % 3 ? dark : paint.rubber, [out * (7.025 + n * 0.022), 12.39, z], [out * (7.025 + n * 0.022), 12.39, Math.min(69.3, z + 1.9)], 0.012, 0.012 + ((n * 7 + z) % 3) * 0.012, 5); for (let z = 47.4; z < 69; z += 1.9) b.box(steel, [0.1, 0.09, 0.05], [out * 7.05, 12.31, z]);
    for (const z of [56, 60.6]) on(s, z, 9.85).put(paint.orange, new TorusGeometry(0.3, 0.07, 8, 20), [0, 0, 0.07]).box(white, [0.13, 0.16, 0.15], [0.3, 0, 0.07]).box(white, [0.13, 0.16, 0.15], [-0.3, 0, 0.07]).box(steel, [0.7, 0.03, 0.12], [0, -0.38, 0.06]);
    on(s, 58.3, 9.9).put(signs.material, signs.words('MUSTER STATION', 0.34, 1.7, '#eef2ee', 90, '#1d6a48'), [0, 0.35, 0.012]);

    // Bridge wing: a glazed cabin on brackets, out over the side deck.
    const w0 = 47.9, w1 = 52.1, m = (w0 + w1) / 2, X = (d: number) => out * (7 + d), wing = new Spot(trim, paint, [X(2.55), 17, m], out * Math.PI / 2);
    b.block(white, [Math.min(X(0), X(2.55)), 16.75, w0], [Math.max(X(0), X(2.55)), 18.05, w1]).block(white, [Math.min(X(0), X(2.75)), 20.05, w0 - 0.2], [Math.max(X(0), X(2.75)), 20.4, w1 + 0.2]).block(dark, [Math.min(X(0), X(2.2)), 18.05, w0 + 0.3], [Math.max(X(0), X(2.2)), 18.07, w1 - 0.3]);
    for (const z of [-1.4, 0, 1.4]) wing.put(glass, room(new PlaneGeometry(1.3, 1.9), z ? 6 : 5), [z, 2.05, -0.02]);
    for (const z of [-2.1, -0.7, 0.7, 2.1]) wing.box(white, [0.12, 2.05, 0.12], [z, 2.05, -0.06]);
    for (const [z, turn] of [[w0, Math.PI], [w1, 0]] as const) { const e = new Spot(trim, paint, [X(1.28), 17, z], turn); for (const x of [-0.62, 0.62]) e.put(glass, room(new PlaneGeometry(1.2, 1.95), 6), [x, 2.05, -0.02]); for (const x of [-1.22, 0, 1.22]) e.box(white, [0.12, 2.05, 0.12], [x, 2.05, -0.06]); }
    for (const z of [w0 + 0.2, m, w1 - 0.2]) b.beam(white, [X(0), 14.75, z], [X(2.3), 16.75, z], 0.13, 0.2).box(white, [0.1, 0.5, 0.3], [X(0.03), 14.85, z]);
    b.beam(steel, [X(2.62), 17.95, w0], [X(2.62), 17.95, w1], 0.07);
    b.box(dark, [0.4, 0.4, 0.9], [X(1.9), 20.62, w0 + 0.5]);
    new Spot(trim, paint, [X(0.02), 12.9, 64.2], out * Math.PI / 2).flood(bulb);
    trim.railing(white, [[out * 7.4, 21, 45.6], [out * 7.4, 21, 70.3]]);
  }
  trim.railing(white, [[-7.4, 21, 45.6], [7.4, 21, 45.6]]).railing(white, [[-7.4, 21, 70.3], [7.4, 21, 70.3]]);

  // Winter: snow on every ledge, icicles under it, and what the meltwater has carried down.
  for (const y of [12, 14.6, 17]) {
    const line = (a: V3, c: V3, o: V3) => { lip(b, snow, [a[0] + o[0], y + 0.06, a[2] + o[2]], [c[0] + o[0], y + 0.06, c[2] + o[2]], 0.13, 0.09, 0.36); drops.hang([a[0] + o[0] * 1.8, y - 0.06, a[2] + o[2] * 1.8], [c[0] + o[0] * 1.8, y - 0.06, c[2] + o[2] * 1.8], 0.5, 6); };
    for (const x of [-1, 1]) line([x * 7, y, 46], [x * 7, y, 70], [x * 0.05, 0, 0]); line([-7, y, 70], [7, y, 70], [0, 0, 0.05]); if (y < 17) line([-7, y, 46], [7, y, 46], [0, 0, -0.05]); else for (const x of [-5.55, 5.55]) line([x - 1.5, y, 46], [x + 1.5, y, 46], [0, 0, -0.05]);
  }
  for (const y of [11.93, 14.53, 16.93, 20.7]) for (let n = 0; n < 60; n++) { const u = drops.luck() * 24, k = n % 4, at: V3 = k < 2 ? [k ? 7 : -7, y, 46 + u] : [u * 0.583 - 7, y, k === 2 ? 46 : 70]; paint.grime.drip(at, 0.05 + drops.luck() * 0.3, 0.4 + drops.luck() ** 2 * 2.6, n % 3 ? 'rust' : 'dirt', 0.35 + drops.luck() * 0.5); if (n % 3 === 0) paint.grime.drip([at[0], y, at[2] + (k < 2 ? 0.5 : 0)], 0.6, 0.8, 'ice', 0.6); }
  for (const x of [-1, 1]) { lip(b, snow, [x * 7.4, 21.02, 45.4], [x * 7.4, 21.02, 70.4], 0.5, 0.2, 0.3); drops.hang([x * 7.6, 20.73, 45.4], [x * 7.6, 20.73, 70.4], 0.95, 8); drops.hang([x * 4, 16.58, 42.5], [x * 4, 16.58, 46], 0.6, 8); }
  lip(b, snow, [-7.5, 21.02, 45.6], [7.5, 21.02, 45.6], 0.42, 0.18, 0.3); drops.hang([-7.55, 20.73, 45.36], [7.55, 20.73, 45.36], 0.85, 9); drops.hang([-7.55, 20.73, 70.48], [7.55, 20.73, 70.48], 1, 7); drops.hang([-4, 16.58, 42.47], [4, 16.58, 42.47], 0.75, 9);
  for (const x of [-3.4, -1.15, 1.15, 3.4]) drops.hang([x, 16.4, 43], [x, 15, 45.6], 0.4, 6);
  for (const x of [-1, 1]) { drops.hang([x * 7.1, 16.76, 47.9], [x * 9.5, 16.76, 47.9], 0.7, 8); drops.hang([x * 9.55, 16.76, 47.9], [x * 9.55, 16.76, 52.1], 0.8, 9); drops.hang([x * 9.75, 20.06, 47.7], [x * 9.75, 20.06, 52.3], 0.5, 8); cap(b, snow, [x > 0 ? 7.1 : -9.7, 20.4, 47.8], [x > 0 ? 9.7 : -7.1, 20.4, 52.2], 0.2); }

  // Back: two galleries with railings over the stern deck, ladders, doors and the towing winch.
  for (const x of [-4.6, 0, 4.6]) on('back', x, 9).door(white, x ? pick() : 1); for (const x of [-2.4, 2.4, 6.3, -6.3]) on('back', x, 10.9).porthole(pick()); for (const x of [-4.6, 4.6]) on('back', x, 11.4).lamp(bulb);
  for (const [y, d, w] of [[12.72, 3.2, 6.2], [16.95, 2, 5]] as const) {
    b.block(white, [-w, y - 0.16, 70], [w, y, 70 + d]).box(steel, [w * 2 - 0.2, 0.02, d - 0.2], [0, y + 0.01, 70 + d / 2]); trim.railing(white, [[-w, y, 70.1], [-w, y, 70 + d - 0.05], [w, y, 70 + d - 0.05], [w, y, 70.1]]);
    for (const x of [-w + 0.3, -w / 3, w / 3, w - 0.3]) b.beam(white, [x, y - 0.25, 70], [x, y - 0.25, 70 + d], 0.1, 0.2);
    for (const x of [-3, 3]) on('back', x, y).door(white, 2); for (const x of [-4.6, 4.6]) on('back', x, y + 1.3).window(0.9, 0.85, pick());
  }
  trim.ladder(steel, [1.2, 12.72, 70], 5.3, 0, true).ladder(steel, [-1.2, 16.95, 70], 5, 0, true);
  b.put(dark, new CylinderGeometry(0.42, 0.42, 1.7, 18), new Matrix4().makeTranslation(-0.6, 13.4, 71.5).multiply(Z90)); for (const x of [-1.5, 0.3]) b.put(yellow, new CylinderGeometry(0.62, 0.62, 0.07, 20), new Matrix4().makeTranslation(x, 13.4, 71.5).multiply(Z90)).box(yellow, [0.12, 0.8, 1.1], [x * 1.12, 13.1, 71.5]); b.box(steel, [0.7, 0.75, 0.8], [1, 13.15, 71.5]);
  for (const x of [-5.4, 5.4]) b.put(white, new CapsuleGeometry(0.32, 0.8, 4, 12), new Matrix4().makeTranslation(x, 13.2, 72.4).multiply(X90)); for (const x of [-4, 4]) new Spot(trim, paint, [x, 12.4, 73.2], 0).flood(bulb, 0.2);
  for (const [x, r] of [[-5.6, 0.16], [-5.15, 0.1], [5.7, 0.13]] as const) { trim.pipe(steel, [[x, 17, 70.22], [x, 22, 70.22], [x, 22.4, 69.6]], r, 0.35, 10); for (const y of [18, 19.6]) b.box(steel, [r * 2.6, 0.06, 0.24], [x, y, 70.12]); }

  for (const [y, d, w] of [[12.72, 3.2, 6.2], [16.95, 2, 5]] as const) { drops.hang([-w, y - 0.16, 70 + d], [w, y - 0.16, 70 + d], 0.7, 8); lip(b, snow, [-w, y + 0.01, 70.12], [w, y + 0.01, 70.12], 0.3, 0.12, 0.34); }
  roof(stage, paint, signs, b, trim);
}

/** A hydrant with its valve and a coupling, close to the wall. */
function hydrant(o: Spot) { const { red, steel } = o.paint; o.rod(red, [0, -0.52, 0.07], [0, 0.1, 0.07], 0.04, 10).rod(red, [0, 0, 0.06], [0, 0, 0.13], 0.035, 10).put(steel, new TorusGeometry(0.06, 0.009, 6, 16), [0, 0.14, 0.075], X90).rod(steel, [0, 0.1, 0.07], [0, 0.15, 0.07], 0.012, 6).rod(steel, [0, 0, 0.125], [0, 0, 0.15], 0.045, 12).drip([0, -0.1, 0], 0.15, 0.4); }

/** Funnel, masts, radar, domes, rafts and vents on the roof (y 21). */
function roof(stage: Stage, paint: Paint, signs: Signs, b: Batch, trim: Batch) {
  const { white, steel, dark, red, glass, redLight } = paint, bulb = stage.bulbs, H = 21, put = (m: Material, g: BufferGeometry, at: V3, turn?: Matrix4) => { const t = new Matrix4().makeTranslation(...at); b.put(m, g, turn ? t.multiply(turn) : t); };
  // Engine casing with the funnel.
  b.block(white, [-3.4, H, 57], [3.4, 23.3, 68.4]).block(white, [-3.55, 23.3, 56.85], [3.55, 23.42, 68.55]); trim.railing(white, [[-3.4, 23.42, 60.4], [-3.4, 23.42, 57.05], [3.4, 23.42, 57.05], [3.4, 23.42, 60.4]]);
  for (const s of [-1, 1]) { for (const z of [58.6, 61, 63.4, 65.8]) new Spot(trim, paint, [s * 3.4, 22.2, z], s * Math.PI / 2).louvre(1.7, 1.2); }
  const front = new Spot(trim, paint, [0, H, 57], Math.PI); front.door(white, 7); for (const x of [-2.2, 2.2]) front.rod(steel, [x, 0, 0.1], [x, 2.3, 0.1], 0.05); trim.ladder(steel, [1.4, H, 57], 3.4, Math.PI);
  // The funnel leans back a little: a loft through three rings.
  const ring = (y: number, w: number, l: number, z: number) => Array.from({ length: 24 }, (_, n): V3 => { const a = (n / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 0.55; return [Math.sign(c) * Math.pow(Math.abs(c), e) * w, y, z + Math.sign(s) * Math.pow(Math.abs(s), e) * l]; });
  const loft = (m: Material, y0: number, y1: number, grow = 0) => { const k = (y: number) => (y - 23.4) / 4, at = (y: number) => ring(y, 1.65 - k(y) * 0.2 + grow, 2.6 - k(y) * 0.3 + grow, 63.4 + k(y) * 0.55), p = at(y0), q = at(y1); for (let n = 0; n < 24; n++) { const a = p[n]!, c = p[(n + 1) % 24]!, d = q[n]!, e = q[(n + 1) % 24]!; b.put(m, quad([a, d, e, c])); } };
  loft(red, 23.4, 25.3); loft(white, 25.3, 26.2, 0.012); loft(red, 26.2, 26.6); loft(dark, 26.6, 27.4, 0.02); loft(dark, 27.3, 27.45, 0.09); loft(steel, 25.27, 25.33, 0.05); loft(steel, 26.17, 26.23, 0.05);
  b.box(dark, [2.9, 0.05, 4.7], [0, 27.2, 63.95]);
  for (const [x, z, r, up] of [[-0.6, 62.8, 0.36, 1.2], [0.6, 62.8, 0.36, 1.2], [-0.55, 64.2, 0.27, 0.95], [0.5, 64.2, 0.27, 0.95], [0, 65.4, 0.17, 1.3]] as const) b.rod(paint.chain, [x, 27, z], [x, 27.2 + up, z + 0.12], r, 14).rod(dark, [x, 27.2 + up - 0.02, z + 0.12], [x, 27.21 + up, z + 0.12], r * 0.82, 14).rod(steel, [x, 27.5, z + 0.03], [x, 27.58, z + 0.04], r + 0.05, 14);
  for (const s of [-1, 1]) new Spot(trim, paint, [s * 1.655, 25.72, 63.7], s * Math.PI / 2).put(signs.material, signs.sheet(1.5, 0.8, 100, (x, w, h) => { x.strokeStyle = x.fillStyle = '#7f2115'; x.lineWidth = h * 0.13; x.beginPath(); x.moveTo(w * 0.08, h * 0.88); x.lineTo(w * 0.36, h * 0.16); x.lineTo(w * 0.52, h * 0.52); x.lineTo(w * 0.64, h * 0.3); x.lineTo(w * 0.92, h * 0.88); x.stroke(); }), [0, 0, -0.03]);
  const { snow } = paint, drops = paint.drops!; cap(b, snow, [-3.4, 23.42, 56.95], [3.4, 23.42, 60.2], 0.16); lip(b, snow, [-7, 21, 69.6], [7, 21, 69.6], 0.9, 0.3, 0.24); for (const s of [-1, 1]) { drops.hang([s * 3.56, 23.3, 57], [s * 3.56, 23.3, 68.4], 0.5, 6); lip(b, snow, [s * 3.75, 21, 57], [s * 3.75, 21, 68], 0.7, 0.34, 0.3); }
  // Main mast with platforms, yards, lamps and the two radar scanners.
  const mz = 52.6; b.rod(white, [0, H, mz], [0, 30, mz], 0.24, 14, 0.15).rod(white, [0, 30, mz], [0, 32.4, mz], 0.05, 8); for (const x of [-1.5, 1.5]) b.rod(white, [x, H, mz + 2.1], [0, 27.4, mz + 0.1], 0.11, 10); b.rod(white, [-0.72, 24, mz + 1.06], [0.72, 24, mz + 1.06], 0.06, 8);
  trim.ladder(steel, [0, H + 0.1, mz + 0.2], 8.4, 0);
  for (const [y, w, d] of [[25.4, 1.7, 1.5], [28.2, 1.3, 1.2]] as const) { const z = mz - d / 2 - 0.1; b.box(steel, [w, 0.05, d], [0, y, z]); trim.railing(white, [[-w / 2, y, mz], [-w / 2, y, z - d / 2], [w / 2, y, z - d / 2], [w / 2, y, mz]], 0.75, 0.8).beam(white, [0, y - 0.8, mz - 0.2], [0, y - 0.05, z - d / 3], 0.1); }
  for (const [y, w] of [[27.1, 2.9], [29.4, 1.9]] as const) { b.rod(white, [-w, y, mz], [w, y, mz], 0.05, 8); drops.hang([-w, y - 0.04, mz], [w, y - 0.04, mz], 0.4, 9); lip(b, snow, [-w, y + 0.045, mz], [w, y + 0.045, mz], 0.09, 0.05, 0.3); for (const x of [-w, -w * 0.6, w * 0.6, w]) b.rod(steel, [x, y, mz], [x, y + (Math.abs(x) === w ? 1.5 : 0.35), mz], 0.018, 5); for (const x of [-w * 0.8, w * 0.8]) { trim.cable(dark, [x, y, mz], [x * 1.4, H + 1, mz + 1.4], 0.008, 0.1, 3); b.box(dark, [0.16, 0.2, 0.16], [x, y + 0.14, mz]); } }
  put(redLight, new SphereGeometry(0.09, 10, 6), [0, 32.45, mz]); for (const y of [26.6, 30.1]) { b.box(dark, [0.2, 0.26, 0.2], [0, y, mz - 0.28]); put(bulb, new SphereGeometry(0.075, 8, 6), [0, y, mz - 0.4]); }
  for (const [y, z, w, speed] of [[25.45, mz - 1, 2.9, 2.6], [28.25, mz - 0.75, 1.9, -3.3]] as const) {
    b.rod(steel, [0, y, z], [0, y + 0.7, z], 0.09).box(white, [0.42, 0.34, 0.5], [0, y + 0.82, z]);
    const scan = new Batch(1e3), own = paint.part(0xd6d2c5, true), O = 500; scan.box(own, [w, 0.17, 0.2], [O, 0, O]).box(own, [w * 0.98, 0.1, 0.1], [O, 0, O + 0.13]).box(own, [0.24, 0.12, 0.24], [O, -0.13, O]);
    const g = new Group(), mesh = scan.build(false); mesh.position.set(-O, 0, -O); g.add(mesh); g.position.set(0, y + 1.16, z); stage.scene.add(g); stage.each(({ seconds }) => { if (!stage.game.powerOff) g.rotation.y += seconds * speed; });
  }
  // Satellite domes, whips, search lamps, magnetic compass, horn.
  for (const [x, z, r] of [[-4.9, 51.6, 0.95], [4.9, 51.6, 0.95], [-2.9, 55, 0.42], [2.9, 55, 0.42], [5, 55.2, 0.55]] as const) { b.rod(white, [x, H, z], [x, H + 1.1, z], r * 0.35, 12); put(steel, new CylinderGeometry(r * 0.8, r * 0.5, 0.16, 16), [x, H + 1.1, z]); put(white, new SphereGeometry(r, 20, 14, 0, Math.PI * 2, 0, 2.3), [x, H + 1.15 + r * 0.7, z]); }
  for (const [x, z, h] of [[-6.9, 47, 5.5], [6.9, 47, 5.5], [-6.9, 56, 7], [6.9, 56, 4.5], [-3.1, 68, 6], [3.1, 68, 6]] as const) b.rod(steel, [x, H, z], [x, H + 0.5, z], 0.04, 6).rod(white, [x, H + 0.5, z], [x, H + h, z], 0.02, 5, 0.007);
  for (const x of [-5.2, 5.2]) { b.rod(steel, [x, H, 46.3], [x, H + 1.15, 46.3], 0.06).box(steel, [0.5, 0.06, 0.1], [x, H + 1.15, 46.3]); const lean = new Matrix4().makeRotationX(Math.PI / 2 + 0.25); put(dark, new CylinderGeometry(0.27, 0.22, 0.42, 16), [x, H + 1.45, 46.25], lean.clone().multiply(new Matrix4().makeRotationX(Math.PI))); put(steel, new TorusGeometry(0.27, 0.025, 5, 18), [x, H + 1.4, 46.05], new Matrix4().makeRotationX(-0.25)); put(glass, new CylinderGeometry(0.25, 0.25, 0.01, 16), [x, H + 1.4, 46.045], lean); }
  // Rafts in their cradles, vents, fan housings, boxes and pipes.
  for (const s of [-1, 1]) for (const z of [57.6, 59.4, 61.2]) { const x = s * 6.3; put(white, new CapsuleGeometry(0.36, 0.85, 4, 14), [x, H + 0.62, z], X90); for (const d of [-0.35, 0.35]) { b.box(steel, [0.7, 0.28, 0.07], [x, H + 0.14, z + d]); put(dark, new TorusGeometry(0.365, 0.016, 4, 16), [x, H + 0.62, z + d]); } }
  for (const [x, z, h] of [[-5, 64.4, 1.1], [5.2, 63.4, 1.1], [5.2, 65.2, 0.8], [-5.4, 66.4, 1.3], [4.5, 48.9, 0.7], [-4.4, 48.8, 0.7]] as const) { b.rod(white, [x, H, z], [x, H + h, z], 0.2, 12); put(white, new CylinderGeometry(0.16, 0.4, 0.2, 16), [x, H + h + 0.14, z]); put(steel, new CylinderGeometry(0.4, 0.4, 0.06, 16), [x, H + h + 0.02, z]); }
  for (const [x, z] of [[-5.4, 68.3], [5.2, 67.6]] as const) { b.box(white, [1.7, 1, 1.2], [x, H + 0.6, z]).box(steel, [1.8, 0.1, 1.3], [x, H + 0.08, z]); put(dark, new CylinderGeometry(0.42, 0.42, 0.04, 18), [x, H + 1.11, z]); for (const r of [0.15, 0.28, 0.41]) put(steel, new TorusGeometry(r, 0.012, 4, 18), [x, H + 1.14, z], X90); }
  trim.pipe(steel, [[3.6, H + 0.2, 69], [3.6, H + 0.2, 56], [6.2, H + 0.2, 56], [6.2, H + 0.2, 53], [6.95, H + 0.2, 53]], 0.07, 0.2, 8); b.box(steel, [0.3, 0.05, 9], [-3.9, H + 0.16, 52.4]);
  new Spot(trim, paint, [0, 23.3, 57], Math.PI).flood(bulb, 0.25);
}

/** A flat face through four points. */
function quad([a, b, c, d]: V3[]) { const q = new PlaneGeometry(1, 1), p = q.attributes.position!; [a, d, b, c].forEach((v, n) => p.setXYZ(n, ...v!)); q.computeVertexNormals(); return q; }
