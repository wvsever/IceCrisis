import { smooth } from '../../../../arctic-engine/core/rolling.ts';
import type { SnowLand } from '../../../../arctic-engine/land/snow-land.ts';
import { groundOf } from '../../../../arctic-engine/sim/ground.ts';
import { LANE, WIND, type Stage } from '../sim/stage.ts';

/** The stage as the engine draws snowy ground, without its bridges and asphalt. The ice goes on to the shores of the fjord and out to sea. `rocky`: beside the road the land gives way, because the landscape of the Factory brings its rock. */
export const landOf = ({ land, road, bed, beside, ice, hills, paved, sea, half, edge, gravel, walls, heath, tunnel, bridges }: Stage, wide: boolean, rocky = false): SnowLand => ({
  ground: paved ? sunk(bed, road, beside, rocky ? hills!.height : null, half, edge, gravel || hills?.thawed ? 0.16 : 0.35) : bed, ice, lane: gravel ? half : LANE, pass: 3.5, driven: !gravel && !hills?.thawed, ...(hills?.coast ? { coast: true } : {}), ...(hills?.thawed ? { heath: 540, thawed: (x: number, z: number) => (beside(x, z) ? hills.thawed!(x, z) * smooth(edge - 0.2, edge + 0.9, road.locate(x, z).far) : hills.thawed!(x, z)) } : {}), wind: WIND, thinned: land.w * land.h > 2e6, sea: wide ? 13_000 : 2600, ...(sea ? { washed: 1.3 } : {}), ...(heath ? { cleared: heath } : {}), ...(hills?.around ? { crags: hills.thawed ? 0.8 : 0.95 } : {}), farPoint: hills ? Math.max(hills.around ? 0.36 : 0.25, Math.max(land.w, land.h) / 8000) : 0.1875,
  lay(x, z) { if ((hills?.plain || walls) && !beside(x, z)) return { side: 60, beyond: 60, tx: 0, tz: 1 }; const { s, side, far, tx, tz } = road.locate(x, z); /* Under the bridge lies the slope as it is, and no road. */ if (tunnel?.cavern.measured && bridges.some(([a, b]) => s > a - 2 && s < b + 2)) return { side: 60, beyond: 60, tx: 0, tz: 1 }; return { side: side < 0 ? -far : far, beyond: far - edge, tx, tz }; },
});
/** The snow lies below the asphalt, and begins at its edge. `height`: the land, if it gives way to rock. */
function sunk(bed: Stage['bed'], road: Stage['road'], beside: Stage['beside'], height: ((x: number, z: number) => number) | null, TAR: number, EDGE: number, under: number) {
  const { area, cell, grid: { data, width } } = bed;
  return groundOf(area, cell, (x, z) => {
    const y = data[Math.round((z - area.z) / cell) * width + Math.round((x - area.x) / cell)]!, far = beside(x, z) ? road.locate(x, z).far : Infinity, high = height ? height(x, z) : 0;
    return y - under * (1 - smooth(TAR - 0.1, TAR + 0.9, far)) - (high < 0.05 ? 0 : 1.6 * smooth(0.05, 1.4, high) * smooth(EDGE + 4, EDGE + 11, far));
  });
}
