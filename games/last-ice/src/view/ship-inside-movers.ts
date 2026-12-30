import { CanvasTexture, Group, Matrix4, Mesh, RepeatWrapping, SRGBColorSpace } from 'three';
import type { V3 } from '../sim/solid';
import { RoomBatch, Side, type Shared } from './ship-inside-kit';
import { blend, edge, steel, stripes, worn } from './ship-inside-tsl';
import type { Extra } from './photos';
import { own, Solid } from './solid';
import type { Stage } from './stage';
import { abs, max, smoothstep, step, vec2, vec3 } from './tsl';

// ---- Looks. What moves keeps its marks: they are fixed to the thing, not to the world. ----
const striped: Extra = (p) => stripes(p, 1, p.P);
const table: Extra = (p) => { const { P, albedo } = p, e = abs(P.xz).sub(vec2(1.32, 1.47)); albedo.mulAssign(worn(P.xz.mul(0.21)).mul(0.8).add(0.6)); stripes(p, step(0, max(e.x, e.y)), P); };
const plain: Extra = ({ albedo, rough, grain }) => { albedo.mulAssign(grain.mul(0.6).add(0.6)); rough.mulAssign(0.8); };
/** The paint of the gate is made like that of the walls. The level's height of its middle, `high`, keeps the marks of hands where hands are. */
const door: Extra = (p) => { const W = p.P.add(vec3(0, own('high', 'float'), 0)).toVar(); steel({ ...p, W }, { wide: 3.6, high: 3.6, low: 0.9, frame: 0.95, chips: 1.2, gloss: 0.3, deck: 1 }); blend(p.albedo, vec3(0.13, 0.055, 0.028), edge.mul(smoothstep(0.4, 0.5, worn(p.P.xy.mul(1.7))))); };

/** Boards of spruce, one above the other. */
function boards(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d')!; let seed = 9; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 4; n++) {
    const y = n * 128, k = 0.82 + r() * 0.3; x.fillStyle = `rgb(${188 * k},${150 * k},${104 * k})`; x.fillRect(0, y, 512, 128);
    for (let g = 0; g < 46; g++) { const h = y + r() * 128, a = r() * 5, d = r() * 8; x.strokeStyle = `rgba(${60 + r() * 30},${36 + r() * 20},16,${0.1 + r() * 0.3})`; x.lineWidth = 0.6 + r() * 1.8; x.beginPath(); for (let p = 0; p <= 512; p += 32) x.lineTo(p, h + Math.sin(p * 0.012 + a) * d); x.stroke(); }
    for (let g = 0; g < 3; g++) { const p = r() * 512, h = y + 20 + r() * 88; for (let q = 4; q > 0; q--) { x.fillStyle = `rgba(62,34,16,${0.2 + (4 - q) * 0.14})`; x.beginPath(); x.ellipse(p, h, q * 4.2, q * 2.4, 0, 0, 7); x.fill(); } }
    for (let g = 0; g < 26; g++) { x.fillStyle = `rgba(30,22,16,${r() * 0.14})`; x.fillRect(r() * 512, y + r() * 128, 20 + r() * 90, 2 + r() * 9); }
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4; return t;
}

/** Four walls around a drawing whose origin is the middle of a box. */
const sides = (b: RoomBatch, s: Shared, [w, , d]: V3, inset = 0) => [new Side(b, s, 'z', -d / 2 + inset, -1), new Side(b, s, 'z', d / 2 - inset, 1), new Side(b, s, 'x', -w / 2 + inset, -1), new Side(b, s, 'x', w / 2 - inset, 1)] as const;

/** A heavy case for machine parts: boards in a frame, steel corners, runners below. It looks like something that slides. */
export function crate(s: Shared, size: V3): Group {
  const map = boards(), wood = new Solid({ map, bumpMap: map, bumpScale: 1.2, roughness: 0.82, emissive: 0x2a2f33, emissiveMap: map }), dark = new Solid({ map, color: 0xc0ab90, emissive: 0x1c2023, emissiveMap: map, bumpMap: map, bumpScale: 1.2, roughness: 0.86 });
  for (const m of [wood, dark]) { m.emissive.set(0); s.room.dress(m); }
  const b = new RoomBatch(true), [w, h, d] = size, t = 0.07;
  const plank = (m: Solid, sz: V3, at: V3, n: number, turn?: Matrix4) => {
    // Each board shows its own strip of the picture, along its grain.
    const g = new RoomBatch(true).box(m, sz, [0, 0, 0]).build(), geo = (g.children[0] as Mesh).geometry, uv = geo.attributes.uv!, p = geo.attributes.position!, long = sz.indexOf(Math.max(...sz)), off = (n * 0.37) % 1;
    for (let k = 0; k < uv.count; k++) { const across = [0, 1, 2].filter((a) => a !== long).map((a) => p.getComponent(k, a) / sz[a]!); uv.setXY(k, p.getComponent(k, long) / 2 + off, ((n % 4) + 0.5 + (across[0]! + across[1]!) * 0.45) / 4); }
    b.put(m, geo, new Matrix4().makeTranslation(...at).multiply(turn ?? new Matrix4()));
  };
  let n = 0; const rows = 7, low = -h / 2 + 0.14, step = (h - 0.14 - 0.02) / rows;
  b.box(s.dark, [w - 0.2, h - 0.2, d - 0.2], [0, 0.04, 0]);
  for (let r = 0; r < rows; r++) { const y = low + step * (r + 0.5); for (const e of [-1, 1]) { plank(wood, [w - 0.12, step - 0.014, 0.035], [0, y, e * (d / 2 - t)], n++); plank(wood, [0.035, step - 0.014, d - 0.12], [e * (w / 2 - t), y, 0], n++); } plank(wood, [w - 0.02, 0.05, d / rows - 0.014], [0, h / 2 - 0.025, -d / 2 + (d / rows) * (r + 0.5)], n++); }
  for (const e of [-1, 1]) {
    for (const f of [-1, 1]) { plank(dark, [0.2, h - 0.2, 0.06], [f * (w / 2 - 0.1), 0.04, e * (d / 2 - 0.03)], n++); plank(dark, [0.06, h - 0.2, 0.14], [e * (w / 2 - 0.03), 0.04, f * (d / 2 - 0.13)], n++); }
    for (const y of [low + 0.08, h / 2 - 0.14]) { plank(dark, [w - 0.4, 0.17, 0.055], [0, y, e * (d / 2 - 0.028)], n++); plank(dark, [0.055, 0.17, d - 0.4], [e * (w / 2 - 0.028), y, 0], n++); }
    const long = Math.hypot(w - 0.46, h - 0.62), a = Math.atan2(h - 0.62, w - 0.46);
    plank(dark, [long, 0.15, 0.04], [0, 0, e * (d / 2 - 0.036)], n++, new Matrix4().makeRotationZ(a * e)); plank(dark, [0.04, 0.15, long], [e * (w / 2 - 0.036), 0, 0], n++, new Matrix4().makeRotationX(a * e));
    // Runners with steel shoes, corner irons.
    plank(dark, [0.18, 0.14, d], [e * (w / 2 - 0.2), -h / 2 + 0.08, 0], n++); b.box(s.steel, [0.18, 0.014, d], [e * (w / 2 - 0.2), -h / 2 + 0.007, 0]);
    for (const f of [-1, 1]) for (const y of [low + 0.06, h / 2 - 0.09]) { b.box(s.steel, [0.22, 0.2, 0.012], [e * (w / 2 - 0.108), y, f * (d / 2 + 0.002)]).box(s.steel, [0.012, 0.2, 0.22], [e * (w / 2 + 0.002), y, f * (d / 2 - 0.108)]); b.bolts(s.dark, [e * (w / 2 - 0.17), y, f * d / 2], [e * (w / 2 - 0.05), y, f * d / 2], 2, [0, 0, f], 0.018); b.bolts(s.dark, [e * w / 2, y, f * (d / 2 - 0.17)], [e * w / 2, y, f * (d / 2 - 0.05)], 2, [e, 0, 0], 0.018); }
  }
  // The braces all rise to the right; the lettering keeps to the free corners.
  sides(b, s, size).forEach((side, k) => { const left = k % 3 ? -1 : 1; side.sign('crate-up', left * 0.55, 0.45, 0.32, -0.045).sign('crate-text', -left * 0.36, -0.42, 0.33, -0.045); });
  return b.build();
}

/** A conveyor of thick rubber with worn chevron cleats, in a steel frame. */
export function belt(stage: Stage, s: Shared, size: V3): Group {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d')!;
  x.fillStyle = '#1d1e1e'; x.fillRect(0, 0, 512, 256);
  for (let n = 0; n < 900; n++) { const a = Math.abs(Math.sin(n * 12.9898) * 43758.5) % 1, b = Math.abs(Math.sin(n * 78.233) * 43758.5) % 1; x.fillStyle = n % 3 ? 'rgba(120,112,98,.08)' : 'rgba(0,0,0,.25)'; x.fillRect(a * 512, b * 256, 2 + (n % 5), 6 + (n % 40)); }
  for (let k = 0; k < 2; k++) for (const [o, color, w] of [[5, '#0a0a0a', 20], [0, '#2b2b2a', 15], [-3, '#454440', 4]] as const) { x.strokeStyle = color; x.lineWidth = w; x.beginPath(); x.moveTo(0, k * 128 + 104 + o); x.lineTo(256, k * 128 + 24 + o); x.lineTo(512, k * 128 + 104 + o); x.stroke(); }
  x.fillStyle = '#070707'; x.fillRect(0, 0, 5, 256); x.fillRect(507, 0, 5, 256);
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.wrapS = map.wrapT = RepeatWrapping; map.anisotropy = 4; map.repeat.set(4, size[2] / 2);
  const rubber = s.room.dress(new Solid({ map, bumpMap: map, bumpScale: 3, roughness: 0.55 })), b = new RoomBatch(true), [w, h, d] = size;
  b.box(rubber, [w, h, d - 0.24], [0, 0, 0]);
  // Rollers show at both ends between comb plates.
  for (const e of [-1, 1]) { b.rod(s.steel, [-w / 2, h / 2 - 0.075, e * (d / 2 - 0.1)], [w / 2, h / 2 - 0.075, e * (d / 2 - 0.1)], 0.07, 12); b.box(s.steel, [w, h - 0.02, 0.05], [0, 0, e * (d / 2 - 0.025)]); for (let n = -7.5; n < 8; n++) b.box(s.steel, [0.05, 0.02, 0.2], [n, h / 2 - 0.012, e * (d / 2 - 0.1)]); b.box(s.yellow, [0.09, h + 0.05, d], [e * (w / 2 - 0.045), 0.025, 0]); }
  stage.each(({ time }) => { if (!stage.game.powerOff) map.offset.y = -time * 1.5; });
  return b.build();
}

/** A hydraulic press table: a striped plate on polished rams, with a dark well behind them. */
export function press(s: Shared, size: V3): Group {
  const photo = s.room.photo.bind(s.room), b = new RoomBatch(true), [w, h, d] = size, top = h / 2;
  const tread = photo('diamond', { size: 0.62, tint: 0xa39c8c, paint: 0.3, own: true, extra: table });
  const edge = photo('paint', { size: 1, tint: 0x6a6a62, paint: 1, own: true, extra: striped }), body = photo('paint', { size: 1.2, tint: 0x4e5752, paint: 1, own: true, round: true, extra: plain });
  const { chrome } = s;
  b.box(tread, [w, 0.05, d], [0, top - 0.025, 0]).box(edge, [w - 0.01, 0.34, d - 0.01], [0, top - 0.22, 0]).box(body, [w - 0.3, 0.16, d - 0.3], [0, top - 0.46, 0]);
  b.box(s.dark, [w - 0.62, h - 0.5, d - 0.62], [0, -0.25, 0]);
  for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || z) {
    const p: [number, number] = [x * (w / 2 - 0.24), z * (d / 2 - 0.24)], r = x && z ? 0.19 : 0.12;
    b.rod(x && z ? chrome : body, [p[0], -h / 2, p[1]], [p[0], top - 0.4, p[1]], r, 20).rod(s.steel, [p[0], top - 0.62, p[1]], [p[0], top - 0.5, p[1]], r + 0.04, 16);
  }
  // Hoses that follow it, and grease cups.
  for (const sd of sides(b, s, size, 0.3)) { b.cable(s.rubber, sd.at(-0.7, top - 0.55, 0.1), sd.at(0.7, top - 0.55, 0.1), 0.03, 1.1, 8); sd.box(s.steel, -0.7, top - 0.56, 0.1, 0.1, 0.12).box(s.steel, 0.7, top - 0.56, 0.1, 0.1, 0.12); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.rod(s.steel, [x * (w / 2 - 0.12), top - 0.002, z * (d / 2 - 0.12)], [x * (w / 2 - 0.12), top + 0.012, z * (d / 2 - 0.12)], 0.045, 6);
  return b.build();
}

/** The gate to the engine room: a watertight door that sinks into the floor. */
export function gate(s: Shared, size: V3): Group {
  const photo = s.room.photo.bind(s.room), b = new RoomBatch(true), [w, h, d] = size;
  const plate = photo('paint', { size: 1.6, tint: 0x5f7572, paint: 1, own: true, metal: 0, extra: door }); plate.own.high = 1 + h / 2;
  const stripe = photo('paint', { size: 1, tint: 0x6a6a62, paint: 1, own: true, extra: striped });
  b.box(plate, [w, h, d - 0.16], [0, 0, 0]);
  for (const sd of sides(b, s, size, 0.08).slice(0, 2)) {
    sd.frame(plate, 0, 0, w, h, 0.16, 0.08); for (const y of [-0.95, -0.3, 0.35, 1]) sd.box(plate, 0, y, w - 0.3, 0.09, 0.07); for (const u of [-0.72, 0.72]) sd.box(plate, u, 0, 0.08, h - 0.3, 0.06);
    sd.box(stripe, 0, h / 2 - 0.42, w - 0.34, 0.3, 0.05).box(stripe, 0, -h / 2 + 0.3, w - 0.34, 0.24, 0.05).sign('clear', 0, 0.68, 0.2, 0.015);
    sd.ring(s.steel, 0, 0.02, 0.07, 0.3, 0.024, 28).rod(s.steel, [0, 0.02, 0], [0, 0.02, 0.09], 0.07, 12); for (const a of [0.5, 2.6, 4.7]) sd.rod(s.steel, [0, 0.02, 0.07], [Math.cos(a) * 0.3, 0.02 + Math.sin(a) * 0.3, 0.07], 0.014, 6);
    for (const u of [-1.34, 1.34]) for (const y of [-1.2, -0.4, 0.4, 1.2]) sd.box(s.steel, u, y, 0.2, 0.07, 0.05, 0.05).rod(s.dark, [u, y, 0.05], [u, y, 0.08], 0.035, 8);
  }
  return b.build();
}
