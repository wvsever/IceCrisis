import { makeSea } from '../../../../arctic-engine/sim/sea.ts';
import { cornered, makeCourse, type Block } from './track.ts';

/** Ships that lie along a quay, with their size: half the length of the straight part of the side, half the width. */
const boat = (part: number, side: number, turn = 0): Block => ({ kind: 'boat', part, side, half: 3.7, radius: 2.55, turn, high: 9 });
const trawler = (part: number, side: number): Block => ({ kind: 'trawler', part, side, half: 15.4, radius: 5.7, high: 15 });
/** Jetties stand on the bank and end `tip` metres from the middle, in a head that is wide along the channel. */
const jetty = (part: number, tip: number, kind: 'jetty' | 'pier' = 'jetty'): Block => ({ kind, part, side: tip + Math.sign(tip) * 1.2, half: kind === 'pier' ? 3.6 : 5.2, radius: 1.2, high: 2.4 });
const buoy = (part: number, side: number): Block => ({ kind: 'buoy', part, side, half: 0, radius: 1.1, high: 3 });

/** A short lap through a harbour: straight quays, sharp corners, and jetties and ships on alternate sides. */
export const HARBOUR = makeCourse({
  id: 'harbour', name: 'Harbour Run', lane: 13, shore: 16, calves: false,
  line: cornered([[-112, 62, 24], [98, 56, 23], [92, 0, 21], [32, 8, 21], [26, -74, 23], [-44, -66, 23], [-38, -8, 21], [-110, -14, 23]], 62),
  // The quay lies back where the trawler is moored.
  headlands: [[0.106, 1, -7, 40]],
  growlers: [[0.508, -10.3, 1.3], [0.532, 10.4, 1.4], [0.55, 10.8, 1]],
  blocks: [
    trawler(0.106, 14.3), buoy(0.196, -8.5), jetty(0.313, 6.8), buoy(0.357, 9), boat(0.418, 13),
    boat(0.455, -13), buoy(0.578, -9), jetty(0.614, 6.8, 'pier'), buoy(0.655, 9), jetty(0.704, -6.8), boat(0.75, 13),
    jetty(0.808, 6.5), buoy(0.863, -9), boat(0.915, 13),
  ],
  ramps: [[0.115, -4], [0.415, -2], [0.525, 1.5], [0.918, -3.5]],
  fish: [0.045, 0.15, 0.22, 0.285, 0.38, 0.48, 0.56, 0.67, 0.735, 0.83, 0.96], apart: 3.5,
  sea: makeSea([{ long: 26, high: 0.42, way: 3.0 }, { long: 18, high: 0.24, way: 2.1 }, { long: 34, high: 0.3, way: 4.0 }]), sheltered: true,
});
