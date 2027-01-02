/** What stands on the hills of a Norwegian stage: spruces, cabins, cairns and racks for cod. Pure, and the same each time. */
import { rolling } from '../../../../arctic-engine/core/rolling.ts';
import type { Area } from '../../../../arctic-engine/sim/ground.ts';
import type { Hills } from './courses.ts';
import { APRON } from './found.ts';
import { ROCK, type Extra, type Places } from './solid.ts';

/** Metres between two places where a tree may stand, and the farthest from the road that one does: beyond that the haze and the others hide it. */
const STEP = 6.2, FAR = 110;
/** Half the length of a cabin and half its depth, and how far from its middle nothing else stands. */
export const CABIN = { half: 3.4, deep: 2.5, clear: 9 } as const;
/** Half the length of a rack and half its depth, and its height. */
export const RACK = { half: 4, deep: 1.3, high: 3.2 } as const;
/** Metres from the middle of the road to a lamp beside it, and its post. */
export const LAMP = { side: 6.9, r: 0.1, high: 8.5 } as const;
/** Half the width of the deck of a viewpoint, and the height of its railing. */
export const VIEW = { half: 1.9, rail: 1.05 } as const;
/** Houses within so many metres of the road have walls that stop a car, and half of how thick those are. */
const WALLS = 42, THICK = 0.4;
const some = (i: number, j: number, salt: number) => { let h = Math.imul(i + 4001, 374761393) ^ Math.imul(j + 9001, 668265263) ^ Math.imul(salt + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** `clear`: nothing of the road itself stands within so many metres. */
export function sceneryOf({ road, ground, edge, start, finish, tunnel, built }: Places, land: Area, hills: Hills, clear: (x: number, z: number, far: number) => boolean): Extra[] {
  /** Over a tunnel and close to where it begins: there the land is a roof. Where the walls were measured, also over the tunnel that is closed. */ const roof = (s: number, far: number, x: number, z: number) => !!tunnel && s > tunnel.from - 14 && s < tunnel.to + 14 && (far < 34 || (!!tunnel.cavern.measured && tunnel.dug(x, z) < 14));
  const all: Extra[] = [], cabins: { x: number; z: number; s: number; side: number }[] = [];
  // Cabins: spread over the stage, each at the most level place around.
  for (let n = 0; n < hills.cabins; n++) {
    const from = start + 60 + ((finish - start - 160) * n) / hills.cabins, long = (finish - start - 160) / hills.cabins; let best: { s: number; side: number; x: number; z: number } | null = null, least = 2.6;
    for (let s = from; s < from + long * 0.8; s += 9) for (const side of hills.lake ? [-46, -38, -31, -24, 24, 31, 38, 46] : [-24, -19, 19, 24]) {
      const p = road.pointAt(s, side); if (road.locate(p.x, p.z).far < Math.abs(side) - 0.5 || !clear(p.x, p.z, CABIN.clear) || (tunnel && s > tunnel.from - 30 && s < tunnel.to + 30)) continue;
      // Not out on the ice: on a lake they stand farther back, on the shore.
      if ((hills.lake || hills.ocean) && hills.height(p.x, p.z) < 1.5) continue;
      const at = [-4, 0, 4].flatMap((a) => [-3, 3].map((b) => ground.height(p.x + p.tx * a - p.tz * b, p.z + p.tz * a + p.tx * b))), uneven = Math.max(...at) - Math.min(...at); if (uneven < least) { least = uneven; best = { s, side, x: p.x, z: p.z }; }
    }
    if (best) { cabins.push(best); all.push({ kind: 'cabin', s: best.s, side: best.side, r: CABIN.deep, high: 4, along: CABIN.half - CABIN.deep }); }
  }
  const free = (x: number, z: number) => cabins.every((c) => Math.hypot(c.x - x, c.z - z) > CABIN.clear);
  if (hills.cairns) for (let s = start + 70, n = 0; s < finish - 50; s += hills.cairns, n++) { const side = (n % 2 ? 1 : -1) * (edge + 4.5), p = road.pointAt(s, side); if (road.locate(p.x, p.z).far > edge + 3 && clear(p.x, p.z, 2.5) && free(p.x, p.z)) all.push({ kind: 'cairn', s, side, r: 0.6, high: 1.5 }); }
  if (hills.racks) for (let s = start + 110, n = 0; s < finish - 60; s += hills.racks, n++) { const side = (n % 2 ? 1 : -1) * (edge + 7.5), p = road.pointAt(s, side); if (road.locate(p.x, p.z).far > edge + 6 && clear(p.x, p.z, RACK.half + 2) && cabins.every((c) => Math.hypot(c.x - p.x, c.z - p.z) > CABIN.clear + RACK.half)) all.push({ kind: 'rack', s, side, r: RACK.deep, high: RACK.high, along: RACK.half - RACK.deep }); }
  // A lamp stands a little farther on where something else is in its way.
  if (hills.lamps) { const [from, to, every] = hills.lamps; for (let s = from; s < to; s += every) for (let on = 0; on < 24; on += 4) { const p = road.pointAt(s + on, LAMP.side); if (!clear(p.x, p.z, 1) || built?.(p.x, p.z, 0.5)) continue; all.push({ kind: 'lamp', s: s + on, side: LAMP.side, r: LAMP.r, high: LAMP.high }); break; } }
  const lit = all.filter((e) => e.kind === 'lamp');
  if (hills.woods) for (let j = 1; j * STEP < land.h; j++) for (let i = 1; i * STEP < land.w; i++) {
    const x = land.x + (i + 0.8 * some(i, j, 1)) * STEP, z = land.z + (j + 0.8 * some(i, j, 2)) * STEP, high = hills.height(x, z); if (high < 2.5 || high > hills.line) continue;
    // Woods with clearings, thinner towards the height where none grow, and fewer far from the road.
    const { s, side, far } = road.locate(x, z); if (far > (hills.reach ?? FAR) || far < edge + 4.5 || s < 2 || s > road.length - 2 || roof(s, far, x, z) || (hills.steep?.(x, z) ?? 0) > 1 || hills.river?.some((p) => Math.hypot(p[0] - x, p[1] - z) < 12) || hills.open?.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2])) continue;
    const thick = hills.woods * Math.min(1, (hills.line - high) / 14) * (rolling(x * 0.016, z * 0.016, 71) > 0.36 ? 0.85 : 0.12) * (far < 45 ? 1 : 0.5), wood = hills.grown?.(x, z); if (some(i, j, 3) > (wood ? Math.min(1, wood.share * 1.3) * (far < 60 ? 1 : far < 170 ? 0.7 : 0.5) : thick)) continue;
    // Nobody plants a tree before the windows.
    if (cabins.some((c) => Math.abs(c.s - s) < 11 && c.side * side > 0 && far < Math.abs(c.side)) || !free(x, z) || (far < edge + 16 && !clear(x, z, 1.2)) || (wood && built?.(x, z, 1)) || lit.some((e) => Math.abs(e.s - s) < 4 && far < 14 && side > 0)) continue;
    // Near the road the young ones stand; the plough and the saw keep the rest away.
    const tall = wood ? Math.max(2, Math.min(11, wood.tall * (0.6 + 0.5 * some(i, j, 4)))) : (far < edge + 8 ? 3.5 : 6) + (far < edge + 8 ? 4 : 9) * some(i, j, 4); all.push({ kind: 'tree', s, side: side < 0 ? -far : far, r: 0.1 + tall * 0.014, high: tall });
  }
  // The walls of the lodge, of the same thickness as those of the houses.
  for (const h of hills.lodge ?? []) { const c = Math.cos(h.turn), s = Math.sin(h.turn), a = h.w / 2 - THICK, b = h.d / 2 - THICK; for (const way of [-1, 1]) for (const [x, z, ax, az] of [[h.x - s * b * way, h.z + c * b * way, c * a, s * a], [h.x + c * a * way, h.z + s * a * way, -s * b, c * b]] as const) { const at = road.locate(x, z); all.push({ kind: 'house', s: at.s, side: at.side, r: THICK, high: h.ridge, at: [x, z, ax, az] }); } }
  if (hills.boulders) for (const [x, z, r] of hills.boulders) { const { s, side, far } = road.locate(x, z); if (far > edge + r + 1.2 && s > 4 && s < road.length - 4 && clear(x, z, r + 0.3)) all.push({ kind: 'rock', s, side, r, high: ground.height(x, z) + ROCK * r, at: [x, z, 0, 0] }); }
  if (hills.found) {
    const { houses, trees, racks, deck = [] } = hills.found, put = (kind: Extra['kind'], x: number, z: number, ax: number, az: number, r: number, high: number) => { const { s, side } = road.locate(x, z); all.push({ kind, s, side, r, high, at: [x, z, ax, az] }); };
    // The walls of a house, or the edge of its deck, as far from the road as a car gets before it is put back.
    for (const h of houses) if (h.far < WALLS + Math.max(h.w, h.d) / 2) { const c = Math.cos(h.turn), s = Math.sin(h.turn), out = (h.deck ? APRON : 0.05) - THICK, a = h.w / 2 + out, b = h.d / 2 + out; for (const way of [-1, 1]) { put('house', h.x - s * b * way, h.z + c * b * way, c * a, s * a, THICK, h.ridge); put('house', h.x + c * a * way, h.z + s * a * way, -s * b, c * b, THICK, h.ridge); } }
    // A viewpoint is as wide as its deck, up to its railing.
    for (let k = 0; k + 1 < deck.length; k++) { const [a, b, y] = deck[k]!, [c, d] = deck[k + 1]!; put('house', (a + c) / 2, (b + d) / 2, (c - a) / 2, (d - b) / 2, VIEW.half, y + VIEW.rail); }
    const stands = (x: number, z: number, far: number) => road.locate(x, z).far > edge + far && clear(x, z, far);
    for (const [x, z, turn] of racks) if (stands(x, z, RACK.half + 1)) { const l = RACK.half - RACK.deep; put('rack', x, z, Math.cos(turn) * l, Math.sin(turn) * l, RACK.deep, ground.height(x, z) + RACK.high); }
    for (const [x, z, tall] of trees) if (stands(x, z, 2.5)) put('tree', x, z, 0, 0, 0.1 + tall * 0.014, ground.height(x, z) + tall);
  }
  return all;
}
