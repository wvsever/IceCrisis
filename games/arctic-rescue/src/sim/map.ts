import { floeOf, gap, makeFloe, nearby, packIce, play, type Field, type Floe } from '../../../../arctic-engine/sim/floes.ts';
import { between, pick, randomOf, type Random } from '../../../../arctic-engine/core/random.ts';
import { faults, type Mission } from '../missions/mission.ts';

export const SWAY = 0.3;
/** The widest water, measured at the start, that a cub hops over by itself, and the widest it gets over when a bear helps. */
export const HOP = 1.7, HELPED = 3.3;
export interface Place { id: number; x: number; z: number }
export interface Break { id: number; tick: number }
export interface Map { field: Field; /** Where a cub can get, with help, from every piece. */ near: ReadonlyMap<number, readonly number[]>; shore: number; shelters: Place[]; /** One for each cub. */ sites: Place[]; /** Only the server knows these. */ breaks: Break[] }

/** Which pieces a cub can get to from this one, on ice that `there` still counts. Works with the ice at rest and room for the swell. */
function links(field: Field, reach: number): globalThis.Map<number, number[]> {
  const out = new globalThis.Map<number, number[]>(field.floes.map((f) => [f.id, []]));
  field.floes.forEach((a, n) => { for (const b of field.floes.slice(n + 1)) if (nearby(field, a, b, 0, reach + 3) && restGap(field, a, b) + play(field, a, b) <= reach) { out.get(a.id)!.push(b.id); out.get(b.id)!.push(a.id); } });
  return out;
}
/** The gap without the swell. */
function restGap(field: Field, a: Floe, b: Floe) { return gap({ ...field, sway: 0, spread: 0 }, a, b, 0).width; }
export function reachable(near: ReadonlyMap<number, readonly number[]>, from: number, gone: ReadonlySet<number>): Set<number> {
  const seen = new Set([from]), wait = [from];
  while (wait.length) for (const to of near.get(wait.pop()!) ?? []) if (!seen.has(to) && !gone.has(to)) { seen.add(to); wait.push(to); }
  return seen;
}

/** Makes the ice of a mission from `seed`; where the cub is and what breaks comes from `secret`. Every break that is planned leaves all firm ice connected for a cub, so the mission can always be finished. */
export function newMap(mission: Mission, seed: number, secret = seed): Map {
  const wrong = faults(mission); if (wrong.length) throw new Error(`Mission ${mission.id}: ${wrong.join(', ')}`);
  const r = randomOf(seed ^ 0x7e5c), hidden = randomOf(secret ^ 0x2b1d);
  for (let attempt = 0; attempt < 60; attempt++) { const map = tryMap(mission, r, hidden); if (map) return map; }
  throw new Error(`Mission ${mission.id}: no way to the shore with seed ${seed}`);
}
function tryMap(m: Mission, r: Random, hidden: Random): Map | null {
  const { width, length, grain } = m, seeds: { x: number; z: number; firm?: boolean }[] = [], at = ([a, b]: readonly [number, number]) => ({ x: (a - 0.5) * (width - grain), z: grain * 0.6 + b * (length - grain * 1.2) });
  const sites = m.sites.map(at), shelters = m.shelters.map(at), firm = [...sites, ...shelters];
  for (const f of firm) seeds.push({ ...f, firm: true });
  const rows = Math.round(length / (grain * 0.87)), columns = Math.round(width / grain);
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const x = ((i + 0.5 + (j % 2 ? 0.25 : -0.25)) / columns - 0.5) * width + between(r, -0.22, 0.22) * grain, z = ((j + 0.5) / rows) * length + between(r, -0.2, 0.2) * grain;
    if (firm.every((f) => Math.hypot(f.x - x, f.z - z) > grain * 0.8)) seeds.push({ x, z });
  }
  const w = width / 2, widths = new globalThis.Map<number, number>(), channel = (a: number, b: number) => { const k = Math.min(a, b) * 4096 + Math.max(a, b); let v = widths.get(k); if (v === undefined) { widths.set(k, v = between(r, ...m.channel)); } return v; };
  const made = packIce(seeds, [-w, 0.9, w, 0.9, w, length, -w, length], channel, 2);
  // The shore: firm land with a wavy front would hide where it ends, so it is straight.
  const shore = makeFloe(1, [-w - 25, -34, w + 25, -34, w + 25, 0, -w - 25, 0], true)!;
  const field: Field = { floes: [shore, ...made.filter((f): f is Floe => !!f && f.area > 25)], rev: 1, nextId: seeds.length + 2, sway: SWAY, spread: 0 };
  if (firm.some((_, n) => !made[n])) return null;
  const near = links(field, HELPED), anchors = firm.map((_, n) => made[n]!.id), whole = (gone: ReadonlySet<number>) => { const seen = reachable(near, 1, gone); return anchors.every((a) => seen.has(a)); };
  if (!whole(new Set())) return null;

  // A hummock at the back of every shelter and of every place where the cub may be: a landmark that gives nothing away.
  field.rocks = firm.map((_, n) => ({ x: made[n]!.x, z: Math.round((made[n]!.z + 3.6) * 100) / 100, r: 1.7 }));

  const gone = new Set<number>(), breaks: Break[] = [], left = field.floes.filter((f) => !f.firm).map((f) => f.id);
  while (breaks.length < m.breaks.most && left.length) { const [id] = left.splice(pick(hidden, left.length), 1); gone.add(id!); if (!whole(gone)) { gone.delete(id!); continue; } breaks.push({ id: id!, tick: Math.round((m.breaks.from + m.breaks.every * breaks.length) * 60) }); }
  const place = (n: number): Place => { const f = made[n]!; return { id: f.id, x: f.x, z: f.z }; };
  const where = sites.map((_, n) => n), drawn = Array.from({ length: m.cubs }, () => place(where.splice(pick(hidden, where.length), 1)[0]!));
  return { field, near, shore: 1, shelters: shelters.map((_, n) => place(sites.length + n)), sites: drawn, breaks };
}
/** Whether a cub could still get from one piece to another at this moment. */
export function solvable(field: Field, from: number, to: number): boolean { return !!floeOf(field, from) && reachable(links(field, HELPED), from, new Set()).has(to); }
