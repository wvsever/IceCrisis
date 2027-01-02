import { BoxGeometry, CylinderGeometry, Matrix4, Mesh, SphereGeometry } from 'three';
import type { Box, V3 } from '../sim/solid';
import { Solid } from './solid';
import { bulkhead, chain, emergency, fan, flange, gauge, litWindow, louvre, tag, tie, turned, warmAir } from './station-gear';
import { freight, settled } from './station-container';
import { cap, chance, drift, drips, icicles, saddle, stain } from './station-snow';
import { dusted, PAINT, sign, thing, type Kit } from './station-steel';
import { handwheel, ring } from './station-tower';

const P = PAINT, D = P.dark.under(1);
let panes: Solid | undefined;
/** Window glass that one can look through, with a cold shine. */
const pane = () => (panes ??= new Solid({ name: 'station glass', color: 0x1a2a30, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.34, depthWrite: false }));

/** What stands in the boxes `site-...`, if the level has them. */
export function extra(kit: Kit, b: Box): boolean {
  const { stage, solid, fine, flat } = kit, [x0, y0, z0] = b.min, [x1, y1, z1] = b.max, x = (x0 + x1) / 2, y = (y0 + y1) / 2, z = (z0 + z1) / 2, w = x1 - x0, h = y1 - y0, l = z1 - z0, name = b.id!.replace(/-\d+$/, '');
  const all = [solid, fine, flat], from = (turn = 0) => all.forEach((p) => p.at(x, y0, z, turn)), done = () => { all.forEach((p) => p.at()); return true; };
  switch (name) {
    case 'site-boiler': {
      all.forEach((p) => p.at(x, y, z)); freight(kit, solid, fine, flat, [w, h, l], 2, { open: true, color: 2, blank: true }); from(); settled(kit, b.min, b.max, 0.4); boiler(kit, w, h, l);
      stain(kit, 1, x1 + 0.6, z - 1, 2.6, l + 1); stain(kit, 0, x1 + 0.9, z1 - 0.4, 3, 3.4);
      stage.each(({ eye, effects }) => { if (!stage.game.powerOff && Math.random() < 0.08 && Math.hypot(eye.x - x, eye.z - z) < 50) effects.mist([x - w * 0.2, y1 + 2.7, z + (Math.random() < 0.5 ? -1.3 : 0.5)]); });
      return done();
    }
    case 'site-tank': from(); tank(kit, w, h, l); drift(kit, x0, x1, z0, z1, y0, 0.36); stain(kit, 1, x1 + 0.3, z, 2.4, l + 0.5); return done();
    case 'site-pumps': from(); pumps(kit, w, h, l); drift(kit, x0, x1, z0, z1, y0, 0.2); stain(kit, 0, x, z, w + 3, l + 3); stain(kit, 1, x0, z0, 3, 3); return done();
    case 'site-crates': { // Freight under a tarpaulin, tied down.
      from(); solid.box(P.wood, [w - 0.1, 0.12, l - 0.1], [0, 0.06, 0]); const g = new BoxGeometry(w - 0.03, h - 0.16, l - 0.03, 30, 14, 30), p = g.attributes.position!;
      // Moved by place alone, so that the sides stay sewn to the top.
      for (let n = 0; n < p.count; n++) { const a = p.getX(n), c = p.getZ(n), v = p.getY(n) / (h - 0.16) + 0.5, side = (t: number, half: number) => Math.min(1, Math.max(0, (Math.abs(t) / half - 0.7) / 0.3)), ex = side(a, w / 2), ez = side(c, l / 2), fold = Math.abs(Math.sin(a * 7 + c * 6 + v * 2 + Math.sin(a * 2.3 - c * 1.9) * 1.5)) * 0.075 * (1.1 - v) + 0.05 * v; p.setXYZ(n, a - Math.sign(a) * ex * fold, p.getY(n) - v * (0.015 + 0.012 * Math.sin(a * 4) * Math.sin(c * 5) + 0.05 * Math.max(ex, ez) ** 4), c - Math.sign(c) * ez * fold); }
      g.computeVertexNormals(); solid.put(P.canvas, g, new Matrix4().makeTranslation(0, h / 2 + 0.08, 0)); cap(kit, solid, w - 0.12, l - 0.12, [0, h - 0.02, 0], 4, { lip: 0.2, ice: 0.6 });
      for (const k of [-0.27, 0.27]) for (const c of [0, 1]) { const e = c ? l : w, q = (a: number, v: number): V3 => (c ? [k * w, v, a] : [a, v, k * l]); for (const s of [-1, 1]) { solid.beam(P.orange, q(s * (e / 2 - 0.03), h - 0.03), q(s * (e / 2 + 0.005), 0.1), 0.05, 0.012); fine.box(P.zinc, c ? [0.08, 0.12, 0.03] : [0.03, 0.12, 0.08], q(s * (e / 2 + 0.012), h * 0.5)); } }
      for (let n = 0; n < 12; n++) { const a = (n / 11 - 0.5) * (w - 0.2); ring(fine, P.brass, [a, 0.2, l / 2 - 0.035], [0, 0, 1], 0.022, 0.006, 10); ring(fine, P.brass, [a, 0.2, -l / 2 + 0.035], [0, 0, 1], 0.022, 0.006, 10); } drift(kit, x0, x1, z0, z1, y0, 0.42);
      return done();
    }
    case 'site-reel': { // Cable reels, lying flat.
      for (const k of [-1, 1]) { const at = z + k * l / 4, r = Math.min(w, l / 2) / 2 - 0.02; for (const [a, c] of [[y0, y0 + 0.07], [y1 - 0.07, y1]] as const) solid.rod(P.wood, [x, a, at], [x, c, at], r, 30); solid.rod(P.dark, [x, y1 - 0.005, at], [x, y1 + 0.006, at], 0.09, 12); for (let n = 0; n < Math.floor((h - 0.16) / 0.075); n++) ring(solid, n % 5 ? P.rubber : P.black, [x, y0 + 0.115 + n * 0.075, at], [0, 1, 0], r * 0.84 - (n % 2) * 0.015, 0.04, 30); for (let n = 0; n < 7; n++) solid.box(P.black, [r * 1.8, 0.004, 0.008], [x, y1 + 0.001, at + (n - 3) * r * 0.27]); fine.bolts(P.zinc, [x - r * 0.5, y1, at], [x + r * 0.5, y1, at], 2, [0, 1, 0], 0.04); }
      drift(kit, x0, x1, z0, z1, y0, 0.34); return done();
    }
    case 'site-snowcat': from(); carrier(kit, w, h, l); drift(kit, x0 + 0.1, x1 - 0.1, z0 + 0.2, z1 - 0.2, y0, 0.16); stain(kit, 1, x + 0.4, z1 + 0.5, 2.4, 2.2); return done();
    case 'site-snowcab': from(); cabin(kit, w, h, l); return done();
    case 'site-wellhead': from(); well(kit, w, h, l); return done();
    default: return name === 'site-leg';
  }
}

/** A boiler house in a pale container: stacks, fans, slats, a door, and a window where somebody has left the light on. */
function boiler(kit: Kit, w: number, h: number, l: number) {
  const { solid, fine, flat } = kit, X = w / 2, out: V3 = [1, 0, 0];
  for (const k of [-1.3, 0.5]) {
    const c = -w * 0.2; turned(solid, D, [c, h - 0.03, k], [0, 1, 0], [[0.34, 0], [0.34, 0.06], [0.25, 0.1], [0.245, 1.72], [0.262, 1.74], [0.262, 1.79], [0.2, 1.81], [0.2, 2.32], [0.215, 2.33], [0.215, 2.36], [0.17, 2.36]], 26);
    for (let n = 0; n < 3; n++) ring(fine, P.zinc, [c, h + 0.35 + n * 0.5, k], [0, 1, 0], 0.25, 0.012, 24); for (let n = 0; n < 3; n++) { const a = n * 2.094; fine.rod(P.dark, [c + Math.cos(a) * 0.19, h + 2.3, k + Math.sin(a) * 0.19], [c + Math.cos(a) * 0.24, h + 2.52, k + Math.sin(a) * 0.24], 0.012, 5); } solid.put(D, new CylinderGeometry(0.02, 0.36, 0.16, 20), new Matrix4().makeTranslation(c, h + 2.58, k)); fine.rod(P.zinc, [c, h + 1.3, k], [c + 0.9, h, k + 0.7], 0.008, 4).rod(P.zinc, [c, h + 1.3, k], [c + 0.9, h, k - 0.7], 0.008, 4);
  }
  fan(kit, fine, [X - 0.005, h * 0.66, -2.05], out, 0.36, 8); fan(kit, fine, [X - 0.005, h * 0.66, -1.15], out, 0.36, -7); louvre(fine, P.zinc, [X - 0.005, h * 0.24, -1.6], out, 1.7, 0.55);
  // The window, a door that nobody can open, and the lamp over it.
  litWindow(kit, fine, [X + 0.004, h * 0.62, 0.32], out, 0.82, 0.62); kit.stage.lamp([X - w / 2 + 0.2 + X, h * 0.62, 0.3].map((v, n) => v + [solid.frame.elements[12]!, solid.frame.elements[13]!, solid.frame.elements[14]!][n]!) as V3, 0xffc27a, 2.4);
  solid.box(P.green, [0.05, 1.92, 0.84], [X + 0.004, 1.14, 1.62]); for (const k of [-1, 1]) fine.box(P.dark, [0.07, 2, 0.05], [X + 0.012, 1.16, 1.62 + k * 0.45]); fine.box(P.dark, [0.07, 0.05, 0.95], [X + 0.012, 2.16, 1.62]).box(P.zinc, [0.06, 0.03, 0.16], [X + 0.06, 1.12, 1.92]).box(P.zinc, [0.02, 0.2, 0.09], [X + 0.035, 1.12, 1.95]); for (const v of [0.5, 1.8]) fine.rod(P.zinc, [X + 0.045, v - 0.08, 1.2], [X + 0.045, v + 0.08, 1.2], 0.018, 8); solid.box(P.steel, [0.14, 0.03, 0.9], [X + 0.05, 0.19, 1.62]); sign(kit, flat, 'keepout', [X + 0.031, 1.62, 1.56], out, 0.34); bulkhead(kit, fine, [X + 0.03, 2.36, 1.62], out, 1.6); emergency(kit, fine, [X + 0.01, 2.3, 2.5], out);
  sign(kit, flat, 'unit', [X + 0.02, h * 0.885, 0.32], out, 1.1); fine.box(P.white, [0.02, 0.36, 1.16], [X + 0.008, h * 0.885, 0.32]);
  solid.pipe(P.jacket, [[X + 0.05, 0.4, l * 0.37], [X + 0.05, 0.4, l / 2 - 0.1]], 0.08); fine.box(P.green, [0.12, 0.5, 0.36], [X + 0.04, 1.4, 2.5]).box(P.dark.emergency(), [0.02, 0.05, 0.05], [X + 0.105, 1.56, 2.42]).box(P.green.light(), [0.02, 0.03, 0.03], [X + 0.102, 1.56, 2.5]).box(P.red.light(0.3), [0.02, 0.03, 0.03], [X + 0.102, 1.56, 2.56]); fine.rod(P.rubber, [X + 0.05, 1.65, 2.5], [X + 0.05, h - 0.1, 2.5], 0.018, 7).cable(P.rubber, [X + 0.03, h - 0.12, 2.5], [X + 0.03, h - 0.12, -2.8], 0.016, 0.05);
}

/** Diesel in a lying tank with a ladder, a hatch and a gauge. */
function tank(kit: Kit, w: number, h: number, l: number) {
  const { solid, fine, flat } = kit, r = Math.min(w / 2 - 0.02, h / 2 - 0.12), top = h - 0.03 - r, W = P.white.worn(0.25);
  turned(solid, W, [0, top, 0], [0, 0, 1], [[0.001, -l / 2 + 0.02], [r * 0.5, -l / 2 + 0.06], [r * 0.8, -l / 2 + 0.15], [r * 0.95, -l / 2 + 0.27], [r, -l / 2 + 0.42], [r, l / 2 - 0.42], [r * 0.95, l / 2 - 0.27], [r * 0.8, l / 2 - 0.15], [r * 0.5, l / 2 - 0.06], [0.001, l / 2 - 0.02]], 48);
  for (const k of [-0.41, -0.2, 0.2, 0.41]) ring(fine, W.worn(0.42), [0, top, k * l], [0, 0, 1], r, 0.011, 48);
  for (const k of [-0.33, 0, 0.33]) { solid.box(D, [w - 0.1, 0.62, 0.22], [0, 0.31, k * l]); solid.put(P.steel, new CylinderGeometry(r + 0.014, r + 0.014, 0.09, 48, 1, true).rotateX(Math.PI / 2), new Matrix4().makeTranslation(0, top, k * l)); for (const a of [-1, 1]) fine.rod(P.zinc, [a * (r + 0.03), top + 0.05, k * l], [a * (r + 0.03), top - 0.35, k * l], 0.014, 6).box(P.steel, [0.07, 0.05, 0.1], [a * (r + 0.02), top + 0.02, k * l]); }
  solid.box(D, [w, 0.12, l], [0, 0.06, 0]); turned(solid, P.steel, [0, h - 0.12, 0.6], [0, 1, 0], [[0.27, 0], [0.27, 0.06], [0.33, 0.065], [0.33, 0.095], [0.001, 0.1]], 24); for (let n = 0; n < 10; n++) { const a = n * 0.628; fine.rod(P.zinc, [Math.cos(a) * 0.3, h - 0.03, 0.6 + Math.sin(a) * 0.3], [Math.cos(a) * 0.3, h, 0.6 + Math.sin(a) * 0.3], 0.016, 6); } handwheel(fine, [0, h + 0.06, 0.6], [0, 1, 0], 0.17);
  solid.ladder(P.yellow, [r + 0.02, 0.1, -1.2], h - 0.4, Math.PI / 2); sign(kit, flat, 'fuel', [w / 2 + 0.004, top, 1.1], [1, 0, 0], 1.7, 0.42); fine.box(P.dark, [0.012, 0.46, 1.74], [w / 2 - 0.006, top, 1.1]); solid.pipe(P.red, [[r * 0.8, 0.5, l / 2 - 0.4], [w / 2 - 0.1, 0.3, l / 2 - 0.4], [w / 2 - 0.1, 0.3, -l / 2 + 0.2]], 0.05);
  flange(fine, [w / 2 - 0.1, 0.3, 0.4], [0, 0, 1], 0.1, P.red, 6, 0.03); handwheel(fine, [w / 2 + 0.05, 0.3, 0.75], [1, 0, 0], 0.09); gauge(kit, fine, flat, [r + 0.03, top + 0.12, -0.3], [1, 0, 0], 0.09, 0.42);
  saddle(kit, solid, [0, top, -l / 2 + 0.3], [0, top, 0.2], r, 3, 0.055, 0.95); saddle(kit, solid, [0, top, 1], [0, top, l / 2 - 0.3], r, 8, 0.055, 0.95); icicles(kit, fine, [w / 2 - 0.1, 0.62, -l / 2 + 0.6], [w / 2 - 0.1, 0.62, l / 2 - 0.5], 0.12, 0.22, 5);
}

/** Two pumps and their motors in a steel frame with a roof of grating. They tremble as long as they run. */
function pumps(kit: Kit, w: number, h: number, l: number) {
  const { stage, solid, fine, flat } = kit, Y = P.yellow.under(1), roof = stage.photo('tread', { size: 0.9, paint: 0.75, tint: 0x4d5457, rough: 1.05, extra: dusted(0.06) });
  solid.box(D, [w, 0.18, l], [0, 0.09, 0]).box(roof, [w - 0.02, 0.035, l - 0.02], [0, h - 0.018, 0]); for (const a of [-1, 1]) { for (const c of [-1, 0, 1]) { solid.box(Y, [0.1, h - 0.03, 0.1], [a * (w / 2 - 0.05), h / 2, c * (l / 2 - 0.05)]); fine.box(P.yellow, [0.14, 0.03, 0.14], [a * (w / 2 - 0.05), 0.2, c * (l / 2 - 0.05)]); } solid.box(Y, [0.1, 0.12, l], [a * (w / 2 - 0.05), h - 0.1, 0]).box(Y, [w, 0.12, 0.1], [0, h - 0.1, a * (l / 2 - 0.05)]); }
  cap(kit, solid, w * 0.62, l * 0.48, [-w * 0.12, h - 0.005, l * 0.2], 7, { lip: 0.01, thick: 0.04, ice: 0 }); icicles(kit, fine, [-w / 2 + 0.03, h - 0.17, -l / 2 + 0.2], [-w / 2 + 0.03, h - 0.17, l / 2 - 0.2], 0.11, 0.3, 2); icicles(kit, fine, [-w / 2 + 0.2, h - 0.17, -l / 2 + 0.03], [w / 2 - 0.2, h - 0.17, -l / 2 + 0.03], 0.12, 0.26, 9);
  const run = thing(kit, (p) => {
    for (const c of [-1, 1]) {
      const m = c * l * 0.24, a: V3 = [1, 0, 0];
      // Motor with ribs, coupling under a guard, and the cast pump.
      turned(p, P.blue, [-1.05, 0.62, m], a, [[0.001, -0.035], [0.12, -0.035], [0.24, -0.03], [0.29, 0.02], [0.3, 0.1], [0.285, 0.1], [0.285, 0.98], [0.3, 0.98], [0.3, 1.04], [0.14, 1.08]], 28); for (let n = 0; n < 26; n++) { const q = n * Math.PI / 13; if (Math.abs(Math.sin(q)) > 0.96 && Math.sin(q) > 0) continue; p.put(P.blue, new BoxGeometry(0.84, 0.045, 0.012), new Matrix4().makeRotationX(q).multiply(new Matrix4().makeTranslation(-0.52, 0.3, 0)).setPosition(-0.52, 0.62 + Math.cos(q) * 0.3, m + Math.sin(q) * 0.3)); }
      p.box(P.dark, [0.36, 0.2, 0.26], [-0.5, 0.98, m]).box(P.zinc, [0.38, 0.02, 0.28], [-0.5, 1.085, m]).rod(P.rubber, [-0.62, 0.95, m - 0.13], [-0.72, 0.2, m - 0.36], 0.022, 7).box(P.dark, [1.95, 0.12, 0.6], [-0.05, 0.25, m]); for (const k of [-0.85, -0.15]) for (const s of [-1, 1]) p.box(P.blue, [0.14, 0.1, 0.12], [k, 0.34, m + s * 0.2]); fine.bolts(P.zinc, [-0.9, 0.31, m - 0.27], [0.75, 0.31, m - 0.27], 5, [0, 1, 0], 0.02);
      p.put(P.orange, new CylinderGeometry(0.15, 0.15, 0.24, 20, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2), new Matrix4().makeRotationX(-Math.PI / 2).setPosition(0.2, 0.62, m)).rod(P.zinc, [0.02, 0.62, m], [0.4, 0.62, m], 0.05, 12);
      turned(p, P.red, [0.62, 0.62, m], a, [[0.08, -0.26], [0.17, -0.25], [0.2, -0.16], [0.36, -0.13], [0.41, -0.08], [0.41, 0.06], [0.36, 0.11], [0.2, 0.14], [0.16, 0.2]], 30); p.rod(P.red, [0.6, 0.72, m + 0.16], [0.6, 0.98, m + 0.06], 0.13, 16);
      flange(p, [0.6, 1.0, m], [0, 1, 0], 0.17, P.red, 8, 0.03); p.pipe(P.jacket, [[0.6, 1.02, m], [0.6, h - 0.22, m], [1.02, h - 0.22, m], [1.02, h - 0.22, c * 0.2]], 0.09).pipe(P.jacket, [[0.78, 0.6, m], [1.15, 0.6, m], [1.15, 0.3, m], [1.15, 0.3, c * (l / 2 - 0.1)]], 0.11); flange(p, [0.86, 0.6, m], [1, 0, 0], 0.19, P.dark, 8, 0.03); handwheel(p, [0.3, 0.95, m + 0.24 * c], [0, 0, c], 0.11);
      gauge(kit, p, p, [0.3, 1.0, m - 0.2], [-0.6, 0.35, -0.7], 0.075, 0.66); p.rod(P.brass, [0.33, 0.96, m - 0.17], [0.5, 0.8, m - 0.05], 0.009, 6); sign(kit, p, 'nine', [-0.55, 0.62, m - 0.335], [0, 0, -1], 0.12);
    }
  });
  const at = [...solid.frame.elements]; run.position.set(at[12]!, at[13]!, at[14]!); kit.stage.scene.add(run); kit.stage.each(({ time }) => { const k = kit.power.value; run.position.y = at[13]! + Math.sin(time * 61) * 0.0035 * k; run.rotation.z = Math.sin(time * 47) * 0.0012 * k; run.rotation.x = Math.cos(time * 53) * 0.001 * k; });
  // Control box on the near post, with lights that tell that all is well.
  fine.box(P.green, [0.14, 0.52, 0.42], [-w / 2 + 0.05, h * 0.6, l * 0.27]).box(P.zinc, [0.015, 0.46, 0.36], [-w / 2 - 0.025, h * 0.6, l * 0.27]); for (const [n, t] of [P.green.light(), P.green.light(0.5), P.orange.light(0.8), P.red.emergency()].entries()) fine.rod(t, [-w / 2 - 0.03, h * 0.72, l * 0.27 - 0.12 + n * 0.08], [-w / 2 - 0.048, h * 0.72, l * 0.27 - 0.12 + n * 0.08], 0.014, 8); sign(kit, flat, 'screen', [-w / 2 - 0.034, h * 0.6, l * 0.27], [-1, 0, 0], 0.17); fine.cable(P.rubber, [-w / 2 + 0.02, h * 0.42, l * 0.27], [-w / 2 + 0.3, 0.2, l * 0.1], 0.016, 0.1);
  sign(kit, flat, 'keepout', [-w / 2 - 0.014, h * 0.55, 0], [-1, 0, 0], 0.6); solid.box(P.white, [0.025, 0.62, 0.64], [-w / 2 + 0.002, h * 0.55, 0]); sign(kit, flat, 'hazard', [0, h - 0.1, -l / 2 - 0.008], [0, 0, -1], w - 0.2, 0.11); sign(kit, flat, 'hazard', [-w / 2 - 0.006, h - 0.1, 0], [-1, 0, 0], l - 0.2, 0.11);
}

/** The station's tracked carrier; `site-snowcab` is its cabin. It looks along +Z. */
function carrier(kit: Kit, w: number, h: number, l: number) {
  const { stage, solid, fine, flat } = kit, t = w * 0.29, r = 0.43, R = P.red.under(1), run = l / 2 - r, round = Math.PI * r, all = 4 * run + 2 * round, pads = Math.round(all / 0.15);
  for (const a of [-1, 1]) {
    const cx = a * (w / 2 - t / 2); solid.box(P.black, [t - 0.2, r * 2 - 0.12, l - r * 2 + 0.1], [cx - a * 0.08, r, 0]);
    // The belt: rubber with a steel bar on every pad, round the wheels at both ends.
    for (let n = 0; n < pads; n++) {
      let s = (n / pads) * all, q: [number, number, number]; if (s < 2 * run) q = [r * 2, -run + s, 0]; else if ((s -= 2 * run) < round) q = [r + Math.cos(s / r) * r, run + Math.sin(s / r) * r, s / r]; else if ((s -= round) < 2 * run) q = [0, run - s, Math.PI]; else { s -= 2 * run; q = [r - Math.cos(s / r) * r, -run - Math.sin(s / r) * r, Math.PI + s / r]; }
      const m = new Matrix4().makeRotationX(q[2]).setPosition(cx, q[0], q[1]); solid.put(P.rubber, new BoxGeometry(t - 0.01, 0.045, 0.147).translate(0, -0.02, 0), m); fine.put(P.zinc.worn(0.42), new BoxGeometry(t - 0.04, 0.03, 0.035).translate(0, 0.012, 0), m); if (n % 2) fine.put(P.dark, new BoxGeometry(0.05, 0.05, 0.06).translate(a * 0.1, -0.065, 0), m);
    }
    for (let n = 0; n < 5; n++) { const at = -l * 0.31 + n * l * 0.155; turned(solid, P.rubber, [cx + a * (t / 2 - 0.14), 0.36, at], [a, 0, 0], [[0.2, 0], [0.29, 0.005], [0.305, 0.03], [0.305, 0.1], [0.29, 0.125], [0.2, 0.13]], 26); turned(solid, P.orange, [cx + a * (t / 2 - 0.12), 0.36, at], [a, 0, 0], [[0.205, 0.08], [0.2, 0.05], [0.1, 0.05], [0.085, 0.11], [0.06, 0.14], [0.001, 0.142]], 22); for (let k = 0; k < 6; k++) { const q = k * Math.PI / 3; fine.rod(P.zinc, [cx + a * (t / 2 - 0.075), 0.36 + Math.cos(q) * 0.14, at + Math.sin(q) * 0.14], [cx + a * (t / 2 - 0.055), 0.36 + Math.cos(q) * 0.14, at + Math.sin(q) * 0.14], 0.014, 6); } }
    for (const c of [-1, 1]) { turned(solid, P.steel, [cx + a * (t / 2 - 0.13), r, c * run], [a, 0, 0], [[0.36, 0], [0.36, 0.05], [0.2, 0.07], [0.12, 0.1], [0.001, 0.11]], 14); for (let n = 0; n < 12; n++) { const q = n * Math.PI / 6; fine.box(P.steel, [0.05, 0.07, 0.07], [cx + a * (t / 2 - 0.1), r + Math.cos(q) * 0.37, c * run + Math.sin(q) * 0.37]); } }
    solid.box(R, [t + 0.02, 0.05, l - 0.3], [cx, 1.0, 0]).box(P.red, [0.03, 0.12, l - 0.3], [cx + a * t / 2, 0.96, 0]); cap(kit, solid, t - 0.02, l * 0.42, [cx, 1.03, l * 0.245], a + 3, { lip: 0.09, thick: 0.05, ice: 0.8 }); fine.box(P.rubber, [t - 0.04, 0.26, 0.015], [cx, 0.86, -l / 2 + 0.17]);
    fine.rod(P.zinc, [a * w * 0.405, h * 0.78, l * 0.1], [a * w * 0.405, h * 0.78, l * 0.2], 0.012, 6); sign(kit, flat, 'nine', [a * (w * 0.4 + 0.006), h * 0.83, l * 0.29], [a, 0, 0], 0.32); for (let n = 0; n < 2; n++) louvre(fine, P.dark, [a * (w * 0.4 - 0.004), h * 0.84, l * 0.15 + n * 0.3 - 0.1], [a, 0, 0], 0.24, 0.24);
  }
  solid.box(P.dark, [w - t * 2, 0.6, l - 0.3], [0, 0.65, 0]).box(P.red, [w * 0.8, h - 1.05, l * 0.4], [0, (h + 1.02) / 2 - 0.03, l * 0.25]).box(P.dark, [w - 0.2, h - 1.1, l * 0.43], [0, (h + 1) / 2 - 0.02, -l * 0.24]).box(P.zinc.under(1), [w - 0.04, 0.04, l * 0.45], [0, h - 0.03, -l * 0.24]);
  cap(kit, solid, w * 0.8, l * 0.4, [0, h - 0.035, l * 0.25], 5, { lip: 0.14, thick: 0.05 });
  // The front: grille, lamps in rings, bumper with a winch.
  const front = l * 0.45; louvre(fine, P.dark, [0, h * 0.82, front - 0.004], [0, 0, 1], w * 0.42, 0.36); for (const a of [-1, 1]) { turned(fine, P.zinc, [a * w * 0.31, h * 0.82, front - 0.02], [0, 0, 1], [[0.1, 0], [0.14, 0.02], [0.14, 0.06], [0.125, 0.07], [0.12, 0.03]], 24); fine.rod(stage.bulbs, [a * w * 0.31, h * 0.82, front + 0.005], [a * w * 0.31, h * 0.82, front + 0.035], 0.12, 22); fine.box(P.orange, [0.1, 0.05, 0.03], [a * w * 0.31, h * 0.69, front + 0.01]); }
  solid.box(P.dark, [w * 0.62, 0.2, 0.16], [0, 0.72, l / 2 - 0.1]).rod(P.zinc, [-0.24, 0.78, l / 2 - 0.02], [0.24, 0.78, l / 2 - 0.02], 0.07, 16); for (let n = 0; n < 9; n++) ring(fine, P.zinc, [-0.2 + n * 0.05, 0.78, l / 2 - 0.02], [1, 0, 0], 0.072, 0.011, 14); for (const a of [-1, 1]) ring(solid, P.yellow, [a * 0.55, 0.66, l / 2 - 0.02], [1, 0, 0], 0.06, 0.018, 14);
  solid.rod(P.rust, [-w * 0.3, h - 0.02, l * 0.12], [-w * 0.3, h + 0.62, l * 0.12], 0.045, 12).rod(P.zinc, [-w * 0.3, h + 0.05, l * 0.12], [-w * 0.3, h + 0.42, l * 0.12], 0.075, 14); icicles(kit, fine, [-w * 0.4, 1.02 - 0.14, l / 2 - 0.16], [w * 0.4, 1.02 - 0.14, l / 2 - 0.16], 0.1, 0.24, 4);
  stage.lamp(new Matrix4().copy(solid.frame).multiply(new Matrix4().makeTranslation(0, h * 0.8, l / 2 + 1.1)).elements.slice(12, 15) as V3, 0xffe2bc, 2.6);
}
/** The cabin: one can see the seats, the wheel, the instruments and what the driver has left behind. */
function cabin(kit: Kit, w: number, h: number, l: number) {
  const { stage, solid, fine, flat } = kit, R = P.red, X = w * 0.47, Z = l * 0.48, sill = h * 0.4, head = h - 0.09;
  solid.box(R.under(1), [w, 0.09, l], [0, h - 0.045, 0]).box(P.canvas, [w - 0.2, 0.02, l - 0.2], [0, h - 0.1, 0]); for (const a of [-1, 1]) { solid.box(R, [0.06, sill, l * 0.94], [a * X, sill / 2, 0]).box(R, [w * 0.94, sill, 0.06], [0, sill / 2, a * Z]); for (const c of [-1, 0.08, 1]) solid.box(R, [0.07, h - 0.05, 0.08], [a * X, h / 2 - 0.02, c * Z]); fine.box(R, [0.07, 0.04, l * 0.94], [a * X, head, 0]).box(R, [w * 0.94, 0.04, 0.07], [0, head, a * Z]).box(P.rubber, [0.075, 0.02, l * 0.9], [a * X, sill + 0.01, 0]).box(P.rubber, [w * 0.9, 0.02, 0.075], [0, sill + 0.01, a * Z]); }
  // Glass, with rime in its corners.
  for (const a of [-1, 1]) { solid.box(pane(), [0.008, head - sill, l * 0.9], [a * X, (head + sill) / 2, 0]).box(pane(), [w * 0.9, head - sill, 0.008], [0, (head + sill) / 2, a * Z]); fine.box(P.rubber, [0.02, 0.012, 0.5], [a * (X + 0.02), 0.2, 0.3 * l]).box(P.zinc, [0.03, 0.03, 0.14], [a * (X + 0.045), sill * 0.72, l * 0.09]).rod(P.dark, [a * X, h * 0.8, Z - 0.05], [a * (X + 0.12), h * 0.84, Z + 0.02], 0.01, 5).box(P.dark, [0.03, 0.2, 0.13], [a * (X + 0.12), h * 0.75, Z + 0.03]); }
  for (const a of [-1, 1]) fine.rod(P.black, [a * 0.3, sill + 0.02, Z + 0.02], [a * 0.3 - 0.22, sill + 0.4, Z + 0.02], 0.007, 5).box(P.black, [0.012, 0.36, 0.012], [a * 0.3 - 0.24, sill + 0.34, Z + 0.016]);
  fine.box(P.black, [w * 0.88, 0.03, l * 0.88], [0, 0.03, 0]); for (const a of [-0.5, 0.5]) { fine.box(P.dark, [0.5, 0.13, 0.5], [a, 0.27, -0.1]).box(P.dark, [0.48, 0.62, 0.12], [a, 0.62, -0.36]).box(P.dark, [0.27, 0.18, 0.09], [a, 1.0, -0.38]).box(P.steel, [0.3, 0.2, 0.3], [a, 0.12, -0.1]); fine.box(P.orange, [0.045, 0.5, 0.01], [a + 0.12, 0.62, -0.295]); }
  const dash = Z - 0.27; fine.box(P.dark, [w * 0.86, 0.3, 0.32], [0, sill - 0.1, dash]).box(P.black, [0.66, 0.17, 0.05], [-0.5, sill + 0.09, dash - 0.02]); for (let n = 0; n < 3; n++) { sign(kit, flat, 'gauge', [-0.7 + n * 0.17, sill + 0.09, dash - 0.05], [0, 0, -1], 0.13); fine.box(P.orange.light(), [0.03, 0.008, 0.004], [-0.7 + n * 0.17, sill + 0.02, dash - 0.05]); } sign(kit, flat, 'screen', [0.1, sill + 0.1, dash - 0.12], [0, 0, -1], 0.24); fine.box(P.black, [0.28, 0.2, 0.05], [0.1, sill + 0.1, dash - 0.09]).box(P.green.light(), [0.2, 0.012, 0.004], [0.1, sill + 0.03, dash - 0.118]).box(P.green.light(0.4), [0.015, 0.015, 0.004], [0.3, sill + 0.02, dash - 0.17]).box(P.red.light(0.7), [0.015, 0.015, 0.004], [0.36, sill + 0.02, dash - 0.17]);
  ring(fine, P.black, [-0.5, sill + 0.02, dash - 0.26], [0, 0.55, -1], 0.17, 0.014, 24); fine.rod(P.dark, [-0.5, sill + 0.02, dash - 0.26], [-0.5, sill - 0.12, dash - 0.06], 0.018, 8); for (const a of [-1, 1]) fine.rod(P.dark, [-0.5, sill + 0.02, dash - 0.26], [-0.5 + a * 0.16, sill + 0.02, dash - 0.26], 0.009, 5); for (const a of [0.0, 0.08]) fine.rod(P.zinc, [a - 0.05, 0.05, 0.25], [a - 0.05, 0.52, 0.2], 0.011, 6).put(P.red, new SphereGeometry(0.028, 10, 8), new Matrix4().makeTranslation(a - 0.05, 0.53, 0.2));
  // A thermos, a mug and a cap on the dashboard; a radio with its curly cord.
  fine.rod(P.green, [0.52, sill + 0.05, dash], [0.52, sill + 0.26, dash], 0.04, 14).rod(P.zinc, [0.52, sill + 0.26, dash], [0.52, sill + 0.31, dash], 0.034, 12).rod(P.white, [0.66, sill + 0.05, dash], [0.66, sill + 0.14, dash], 0.036, 12).put(P.orange, new SphereGeometry(0.1, 14, 8, 0, 7, 0, 1.57), new Matrix4().makeTranslation(0.86, sill + 0.05, dash)); fine.box(P.black, [0.22, 0.07, 0.16], [0.2, h - 0.17, 0.2]).box(P.red.light(), [0.03, 0.008, 0.004], [0.2, h - 0.17, 0.118]);
  const lamp = new Mesh(new BoxGeometry(0.2, 0.02, 0.09), stage.bulbs); lamp.applyMatrix4(solid.frame.clone().multiply(new Matrix4().makeTranslation(0, h - 0.12, -0.2))); stage.scene.add(lamp); stage.lamp(new Matrix4().copy(solid.frame).multiply(new Matrix4().makeTranslation(0, h - 0.4, 0)).elements.slice(12, 15) as V3, 0xffca8a, 1.1);
  // Roof: lamps, beacon, aerial and snow.
  fine.box(P.dark, [w * 0.7, 0.05, 0.08], [0, h + 0.02, l / 2 - 0.1]); for (const a of [-0.6, -0.2, 0.2, 0.6]) { turned(fine, P.dark, [a, h + 0.12, l / 2 - 0.14], [0, 0, 1], [[0.05, 0], [0.085, 0.03], [0.085, 0.1], [0.075, 0.1], [0.07, 0.08]], 18); fine.rod(stage.bulbs, [a, h + 0.12, l / 2 - 0.08], [a, h + 0.12, l / 2 - 0.05], 0.072, 16); }
  fine.rod(P.dark, [0.8, h, -0.8], [0.8, h + 0.04, -0.8], 0.08, 14).rod(P.orange.light(0.6), [0.8, h + 0.04, -0.8], [0.8, h + 0.16, -0.8], 0.06, 14).rod(P.black, [-0.95, h, -0.95], [-1.05, h + 1.5, -1.05], 0.008, 5, 0.003); cap(kit, solid, w - 0.02, l - 0.3, [0, h, -0.13], 3, { lip: 0.2, thick: 0.045 });
}

/** The rail around the borehole, with the heat that comes up from it. */
function well(kit: Kit, w: number, h: number, l: number) {
  const { solid, fine, flat } = kit, c: V3[] = [[-w / 2 + 0.06, 0, -l / 2 + 0.06], [w / 2 - 0.06, 0, -l / 2 + 0.06], [w / 2 - 0.06, 0, l / 2 - 0.06], [-w / 2 + 0.06, 0, l / 2 - 0.06]];
  c.forEach((p, n) => { solid.box(P.yellow, [0.1, h, 0.1], [p[0], h / 2, p[2]]).box(P.steel, [0.2, 0.03, 0.2], [p[0], 0.015, p[2]]); fine.bolts(P.zinc, [p[0] - 0.07, 0.03, p[2] - 0.07], [p[0] + 0.07, 0.03, p[2] + 0.07], 2, [0, 1, 0], 0.016); const q = c[(n + 1) % 4]!; for (const k of [0.32, 0.66, 0.97]) solid.beam(P.yellow, [p[0], h * k, p[2]], [q[0], h * k, q[2]], 0.06); });
  for (const [at, out] of [[[0, h * 0.5, -l / 2], [0, 0, -1]], [[0, h * 0.5, l / 2], [0, 0, 1]]] as [V3, V3][]) { fine.box(P.white, [0.62, 0.62, 0.02], at); sign(kit, flat, 'keepout', [at[0], at[1], at[2] + out[2] * 0.013], out, 0.58); }
  chain(fine, P.zinc, [-w / 2, h * 0.82, -l / 2 + 0.1], [-w / 2, h * 0.82, l / 2 - 0.1], 0.05, 0.12); tie(fine, [w / 2 - 0.06, h * 0.5, l / 2 - 0.06], 'y', 0.075, 3); tag(kit, fine, [w / 2 - 0.2, h * 0.94, -l / 2], 1);
  const e = solid.frame.elements, at: V3 = [e[12]!, e[13]! - 0.5, e[14]!]; warmAir(kit, at, 1.15, 4.6); kit.stage.lamp([at[0], at[1] + 0.9, at[2]], 0xff7a38, 2.2);
}
/** Drops under what hangs over the warm places. */
export const thaw = (kit: Kit) => drips(kit, [...Array(10).keys()].map((n): [V3, number] => [[-2.4 + chance(n) * 4.8, 6.46, 56.5 + chance(n + 5) * 5], 3.2]));
