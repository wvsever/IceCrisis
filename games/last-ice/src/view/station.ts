import { Group, Matrix4, TorusGeometry } from 'three';
import type { V3 } from '../sim/solid';
import { container as cased, freight, plate, settled } from './station-container';
import { column, gantry, mains, site } from './station-site';
import { kitOf, PAINT, sign, thing, type Kit } from './station-steel';
import { base, tower } from './station-tower';
import { life } from './station-life';
import { cap, chance, spike } from './station-snow';
import { chain, tie, turned } from './station-gear';
import { extra, thaw } from './station-yard';
import type { Draw, Stage } from './stage';

let current: Kit | undefined;

/** Draws freight containers, steel and cages in both levels. What never moves goes into the shared batches, which machines() draws at the end. */
export const drawStation = (stage: Stage): Draw => {
  const kit = current = kitOf(stage), moving = new Set(stage.game.level.movers.map((m) => m.id));
  return (b, size) => {
    const [x, y, z] = b.min.map((v, a) => (v + b.max[a]!) / 2) as V3, still = new Group();
    if (b.id?.startsWith('site-') && extra(kit, b)) return still;
    if (stage.harbour && b.kind !== 'cage') return undefined;
    if (b.kind === 'container') {
      const seed = b.min[0] * 7 + b.min[2], look = { open: stage.first || b.max[1] > 8.9 };
      if (b.id && moving.has(b.id)) return cased(kit, size, seed, { ...look, hangs: true });
      const parts = [kit.solid, kit.fine, kit.flat] as const; for (const p of parts) p.at(x, y, z); freight(kit, ...parts, size, seed, look); for (const p of parts) p.at();
      if (stage.first && b.min[1] < 2.1 || b.min[1] === 9) settled(kit, b.min, b.max, stage.first ? 0.44 : 0.26);
      return still;
    }
    if (b.kind === 'cage') return cage(kit, size);
    if (b.kind !== 'steel') return undefined;
    if (b.id === 'gantry') { gantry(kit, b); return still; }
    if (b.id === 'tower-base') { base(kit); return still; }
    if (stage.first) { column(kit, b); return still; }
    return plate(kit, size, b.id?.startsWith('crane') ? PAINT.yellow : PAINT.steel);
  };
};

/** The pump station: tower, drill, pipes and everything around them. */
export function station(stage: Stage) { const kit = kitOf(stage); tower(kit); mains(kit); site(kit); thaw(kit); life(kit); }

/** A freight container of its own, that fills its size. */
export function container(size: V3, seed: number): Group { return cased(current!, size, seed); }

/** A cage of bars with a door, a lock and a floor plate; it goes up in one piece when the power dies. */
function cage(kit: Kit, size: V3): Group {
  const [w, h, l] = size, x = w / 2 - 0.05, y = h / 2, z = l / 2 - 0.05, R = PAINT.red, D = PAINT.dark;
  return thing(kit, (p) => {
    for (const a of [-1, 1]) for (const c of [-1, 1]) { p.box(R, [0.1, h, 0.1], [a * x, 0, c * z]); for (const k of [-1, 1]) p.box(D, [0.24, 0.2, 0.24], [a * (x - 0.05), k * (y - 0.12), c * (z - 0.05)]); }
    for (const k of [-1, 0.06, 1]) { const v = k * (y - 0.06); for (const c of [-1, 1]) p.box(R, [w - 0.1, 0.1, 0.09], [0, v, c * z]).box(R, [0.09, 0.1, l - 0.1], [c * x, v, 0]); }
    const nx = Math.round(w / 0.3), nz = Math.round(l / 0.3);
    for (const c of [-1, 1]) { for (let n = 1; n < nx; n++) p.rod(PAINT.zinc, [-x + (n * 2 * x) / nx, -y + 0.1, c * z], [-x + (n * 2 * x) / nx, y - 0.1, c * z], 0.023, 8); for (let n = 1; n < nz; n++) p.rod(PAINT.zinc, [c * x, -y + 0.1, -z + (n * 2 * z) / nz], [c * x, y - 0.1, -z + (n * 2 * z) / nz], 0.023, 8); }
    // Welds and collars where the bars meet the rails; one bar has been bent by somebody strong.
    for (const c of [-1, 1]) for (const v of [-y + 0.11, 0.06 * (y - 0.06) - 0.05, 0.06 * (y - 0.06) + 0.05, y - 0.11]) { for (let n = 1; n < nx; n++) p.rod(PAINT.steel.worn(0.5), [-x + (n * 2 * x) / nx, v - 0.012, c * z], [-x + (n * 2 * x) / nx, v + 0.012, c * z], 0.034, 8); for (let n = 1; n < nz; n++) p.rod(PAINT.steel.worn(0.5), [c * x, v - 0.012, -z + (n * 2 * z) / nz], [c * x, v + 0.012, -z + (n * 2 * z) / nz], 0.034, 8); }
    // Roof of plate with an eye for the crane and four chains to it, and a floor that is barely higher than the snow.
    p.box(D.under(1), [w - 0.06, 0.04, l - 0.06], [0, y - 0.02, 0]); for (let n = -1; n <= 1; n++) p.box(R, [w - 0.1, 0.05, 0.08], [0, y - 0.065, n * l * 0.28]); p.box(PAINT.steel, [w - 0.2, 0.03, l - 0.2], [0, -y + 0.04, 0]); for (let n = 0; n < 11; n++) p.box(PAINT.zinc, [w - 0.24, 0.008, 0.018], [0, -y + 0.058, (n / 10 - 0.5) * (l - 0.4)]);
    p.put(PAINT.zinc, new TorusGeometry(0.13, 0.03, 8, 18), new Matrix4().makeTranslation(0, y + 0.1, 0)); for (const a of [-1, 1]) for (const c of [-1, 1]) { chain(p, PAINT.zinc, [a * 0.05, y + 0.06, c * 0.03], [a * (x - 0.1), y + 0.03, c * (z - 0.1)], 0.06); turned(p, PAINT.dark, [a * (x - 0.06), y, c * (z - 0.06)], [0, 1, 0], [[0.05, 0], [0.05, 0.03], [0.02, 0.05], [0.001, 0.05]], 12); }
    cap(kit, p, w - 0.06, l - 0.06, [0, y, 0], 6, { lip: 0.16, thick: 0.035, ice: 1.3 }); for (let n = 0; n < 26; n++) { const s = n % 2 ? 1 : -1, t = (chance(n * 3) - 0.5) * (n % 4 < 2 ? w : l) * 0.9, v = 0.06 * (y - 0.06) - 0.05; spike(kit, p, n % 4 < 2 ? [t, v, s * z] : [s * x, v, t], 0.05 + 0.2 * chance(n + 9) ** 2, n); }
    // A cable to the lock, tied to the frame, and a chain with a padlock for good measure.
    p.cable(PAINT.rubber, [w * 0.27, -0.1, -z - 0.08], [x, -y + 0.25, -z - 0.07], 0.014, 0.12).rod(PAINT.rubber, [x, -y + 0.25, -z - 0.07], [x, -y + 0.05, -z - 0.07], 0.014, 6); tie(p, [x, -y + 0.4, -z], 'y', 0.09, 2); chain(p, PAINT.zinc, [w * 0.12, -0.12, -z - 0.05], [w * 0.38, -0.12, -z - 0.05], 0.05, 0.35); p.box(PAINT.brass, [0.07, 0.08, 0.035], [w * 0.25, -0.34, -z - 0.07]);
    // The door's frame, hinges and the lock with its lamp, towards whoever comes.
    for (const a of [-1, 1]) p.box(R, [0.08, h - 0.3, 0.07], [a * w * 0.27, 0, -z - 0.03]); for (const v of [-0.6, 0.6]) p.box(D, [0.16, 0.12, 0.06], [-w * 0.27, v * y, -z - 0.06]);
    p.box(D, [0.34, 0.46, 0.16], [w * 0.27, 0.1, -z - 0.06]).box(PAINT.yellow, [0.26, 0.05, 0.17], [w * 0.27, 0.24, -z - 0.06]).rod(PAINT.zinc, [w * 0.27 - 0.42, 0.02, -z - 0.05], [w * 0.27, 0.02, -z - 0.05], 0.03, 8).rod(PAINT.red.light(), [w * 0.27, 0.37, -z - 0.06], [w * 0.27, 0.43, -z - 0.06], 0.045, 10);
    p.box(PAINT.white, [0.54, 0.54, 0.012], [-w * 0.04, 0.5, -z - 0.035]); sign(kit, p, kit.stage.first ? 'keepout' : 'cargo', [-w * 0.04, 0.5, -z - 0.044], [0, 0, -1], 0.52);
  });
}
