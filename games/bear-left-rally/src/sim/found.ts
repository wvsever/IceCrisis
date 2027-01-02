/** Houses as the surveys found them, from height data of Kartverket, and how they stand beside a road on which cars are fast. */
type Line = readonly (readonly [x: number, z: number])[];

/** Metres from a place to the road, and the way there. */
function toRoad(POINTS: Line, x: number, z: number) { let far = Infinity, tx = 0, tz = 0; for (let k = 0; k + 1 < POINTS.length; k++) { const [a, b] = POINTS[k]!, [c, d] = POINTS[k + 1]!, u = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))), ex = x - a - (c - a) * u, ez = z - b - (d - b) * u, l = Math.hypot(ex, ez); if (l < far) { far = l; tx = ex / l; tz = ez / l; } } return { far, tx, tz }; }
/** A house as it was measured. */
export interface House { readonly x: number; readonly z: number; /** From x to z, the way its ridge runs. */ readonly turn: number; /** Along the ridge and across it. */ readonly w: number; readonly d: number; /** Heights over the sea. */ readonly ridge: number; readonly eaves: number; /** It stands on posts, with a deck around it at this height; 0 on land. */ readonly deck: number; /** Metres from its middle to the road. */ readonly far: number; /** Register of buildings type when known. */ readonly kind?: number }
/** Metres that a deck goes out beyond the walls, and the least from a wall to the middle of the road. */
export const APRON = 1.1, CLEAR = 6.4;
/** Those few that reach too close to the road for a car at speed are moved back from it, by some metres at most. What stands over the water with its middle stands on posts, and a corner that reaches out rests on a wall. `quayAt`: height of the quays at a place; then what has two of its corners over the water stands on posts as well, but for where a quay is. */
export const housesOf = (list: readonly (readonly number[])[], road: Line, heightOf: (x: number, z: number) => number, quayAt?: (x: number, z: number) => number): readonly House[] => list.map(([x, z, deg, w, d, ridge, eaves]) => {
  const turn = (deg! * Math.PI) / 180, c = Math.cos(turn), s = Math.sin(turn), way = toRoad(road, x!, z!), out = Math.abs(way.tx * c + way.tz * s) * (w! / 2) + Math.abs(way.tz * c - way.tx * s) * (d! / 2);
  const over = (at: (x: number, z: number) => number) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, 0]].filter(([a, b]) => { const px = x! + (c * a! * w! - s * b! * d!) / 2, pz = z! + (s * a! * w! + c * b! * d!) / 2; return Math.max(heightOf(px, pz), at(px, pz)) < 0.9; }).length;
  const wet = quayAt ? over(quayAt) > 1 : heightOf(x!, z!) < 0.9, room = CLEAR + (wet ? APRON : 0) + out, back = Math.max(0, room - way.far), px = x! + way.tx * back, pz = z! + way.tz * back, floor = eaves! - (eaves! > 7.6 ? 5.3 : 2.9);
  return { x: px, z: pz, turn, w: w!, d: d!, ridge: ridge!, eaves: eaves!, deck: wet ? Math.max(1.7, Math.min(4.5, floor)) : 0, far: way.far + back };
});
