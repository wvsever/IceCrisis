import { makeSea } from '../../../../arctic-engine/sim/sea.ts';
import { flowing, makeCourse } from './track.ts';

/** The channel through the pack ice: glacier, cliffs, village, tunnel. Its landscape and its falling ice are made for this course alone. */
export const PACK_ICE = makeCourse({
  id: 'pack-ice', name: 'Pack Ice', lane: 12, shore: 17, calves: true,
  line: flowing([
    [-124, -5], [-116, -52], [-72, -84], [-15, -64], [38, -88], [90, -76], [116, -32], [98, 12], [56, 19], [14, 2], [-20, 22], [-52, 68], [-98, 74], [-123, 38],
  ]),
  // Most headlands are where a bend is tightest.
  headlands: [
    [0.05, -1, 4, 17], [0.095, 1, 4, 16], [0.145, 1, 4.5, 17], [0.228, -1, 5.5, 18], [0.305, 1, 4.5, 17], [0.375, -1, 5, 17], [0.47, 1, 5, 17],
    [0.54, 1, 5, 18], [0.665, -1, 5.5, 19], [0.7, 1, 4, 14], [0.8, 1, 5, 17], [0.835, -1, 4, 14], [0.868, 1, 5, 17], [0.925, -1, 4.5, 16],
  ],
  growlers: [[0.12, -10, 1.4], [0.127, -11.8, 1], [0.35, 10.3, 1.4], [0.505, -10.2, 1.5], [0.512, -12, 1], [0.705, -10.5, 1.3], [0.9, 10.5, 1.3]],
  // The bends carry a boat to the outside while it is in the air, so most ramps lie on the inside.
  ramps: [[0.07, 3], [0.165, 2.5], [0.265, 3], [0.415, 3.5], [0.6, 4], [0.74, 2.5], [0.91, 3]],
  fish: [0.035, 0.095, 0.145, 0.225, 0.305, 0.385, 0.47, 0.54, 0.62, 0.675, 0.78, 0.83, 0.95], apart: 4.5,
  sea: makeSea([{ long: 26, high: 0.42, way: 2.6 }, { long: 18, high: 0.24, way: 1.5 }, { long: 34, high: 0.3, way: 3.6 }]), sheltered: true,
});
export const { LENGTH, between, pointAt, bank, nearest } = PACK_ICE;
