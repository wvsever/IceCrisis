/**
 * The stages as data: where each road goes, where it rises, and where the wind has swept it bare. `stage.ts` makes the land from it.
 * The first lies on a frozen fjord and goes around the icebreaker. The others lie in Norway: they have the character of the place whose name they carry, but the roads are invented and follow no real one. Only Atlantic Road, Trollstigen Rv63, Vallavik Rv13, Hamnøy, Ørnevegen, Bergsbotn, Sognefjellet and Gamle Strynefjellsvegen are the real ones, as Kartverket measured them: see `atlantic.ts`, `trollstigen.ts`, `vallavik-rv13.ts`, `hamnoy.ts`, `ornevegen.ts`, `sognefjellet.ts` and `strynefjellsvegen.ts`. `vallavik.ts` has the invented road through the mountain.
 * A new stage is one more entry here; `tests/courses.test.ts` says whether it can be driven.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import type { Area } from '../../../../arctic-engine/sim/ground.ts';
import * as atlantic from './atlantic.ts';
import { ATTRIBUTION, BRIDGES, depthOf, heightOf, HEIGHTS, POINTS, SKERRIES } from './atlantic.ts';
import * as bergsbotn from './bergsbotn.ts';
import * as hamnoy from './hamnoy.ts';
import type { House, Quay } from './hamnoy.ts';
import * as ornevegen from './ornevegen.ts';
import * as sognefjellet from './sognefjellet.ts';
import * as strynefjellsvegen from './strynefjellsvegen.ts';
import type { Grid } from './survey.ts';
import * as trollstigen from './trollstigen.ts';
import type { Cavern } from './cavern.ts';
import * as vallavik from './vallavik.ts';
import * as real from './vallavik-rv13.ts';
import type { Wind } from './wind.ts';

/** What makes a stage of the Norwegian kind: hills instead of sea ice, and what grows and stands on them. */
/** No quays and no bridges for people on foot. */ const ASHORE = { quays: [], planks: () => 0, footbridges: [], floats: [] };
export interface Hills {
  /** Height of the land in metres over the frozen sea, without drifts and road. It has to come down to 0 at the border of the land. */ height(x: number, z: number): number;
  /** Spruces: how densely they stand, 0 to 1, and the height of the land above which none grow. */ readonly woods: number; readonly line: number;
  /** Metres from the road up to which trees stand, where that is farther than elsewhere because one sees the slope from the other side. */ readonly reach?: number;
  /** Places without trees: x, z and metres around. */ readonly open?: readonly (readonly [x: number, z: number, r: number])[];
  /** Cabins near the road, and metres along the road between two cairns with a red T. */ readonly cabins: number; readonly cairns: number;
  /** Metres along the road between two racks on which cod dries; left out where there are none. */ readonly racks?: number;
  /** The road goes over a frozen lake, so the ice is pushed up into heaps and there are no rocks. */ readonly lake?: boolean;
  /** Islands along the open sea, which lies to the left, at -x: no mountains there. The sea is open water, as deep as this in metres, and 0 on land. */ readonly ocean?: (x: number, z: number) => number;
  /** That water is a fjord between mountains on all sides, without swell, and not the ocean. */ readonly fjord?: boolean;
  /** Metres to the line where the land of the stage gives way to the mountains around, below zero beyond it, where that is not its border. */ readonly joint?: (x: number, z: number) => number;
  /** The way of the ferries on that fjord. */ readonly ferry?: readonly (readonly [x: number, z: number])[];
  /** Hardly any wind on that water, so it mirrors the sky and what stands around it. */ readonly still?: boolean;
  /** The real mountains around it, which the land joins at its border; then it does not come down to 0. There is a sea only with `ocean`. */ readonly around?: Grid;
  /** Mountains still farther off, more coarsely, on which those lie at their border. */ readonly beyond?: Grid;
  /** The woods as they were measured: the share of the ground under them, and their height in metres. */ readonly grown?: (x: number, z: number) => { readonly share: number; readonly tall: number };
  /** How much the land rises for each metre: no tree stands on a rock face. */ readonly steep?: (x: number, z: number) => number;
  /** A river that falls over the rock: x, z and height, every ten metres. */ readonly river?: readonly (readonly [x: number, z: number, y: number])[];
  /** Where that sea is as deep as anywhere, far from every shore and from the road: how deep, or 0. It saves working out every metre of it. */ readonly plain?: (x: number, z: number) => number;
  /** Lamps on posts to the right of the road: from and to in metres along it, and how far apart. */ readonly lamps?: readonly [from: number, to: number, every: number];
  /** Houses, trees and racks that were measured, each at its place. */ readonly found?: { readonly houses: readonly House[]; readonly trees: readonly (readonly [x: number, z: number, high: number])[]; readonly racks: readonly (readonly [x: number, z: number, turn: number])[]; /** Quays, and the height of their planks at a place, 0 where there are none. */ readonly quays: readonly Quay[]; readonly planks: (x: number, z: number) => number; /** Bridges for people on foot and quays that float: for the eye, as no car gets that far. */ readonly footbridges: typeof hamnoy.FOOTBRIDGES; readonly floats: typeof hamnoy.FLOATS; /** The deck of a viewpoint that hangs out over the slope: its middle, and the height of its floor. */ readonly deck?: readonly (readonly [x: number, z: number, y: number])[]; /** Snow lies on every roof. */ readonly snowy?: boolean };
  /** Streams that fall into the fjord far off, and houses of a village there, both as they were measured. Only for the eye: nobody gets there. */ readonly afar?: { readonly falls: typeof ornevegen.FALLS; readonly houses: typeof ornevegen.HOUSES };
  /** Mountains among those around that are seen in finer detail. */ readonly finer?: Grid;
  /** Those behind them, coarser. */ readonly beyond?: Grid;
  /** The land of the stage as it was measured: from afar it is drawn as the mountains around it are, so nobody sees where it ends. */ readonly own?: Grid;
  /** The land next to the stage in finer detail than those, which the stage is a part of. */ readonly islands?: Grid;
  /** Where the snow has gone from the land, 0 to 1. */ readonly heath?: (x: number, z: number) => number;
  /** A lodge beside the road, as it was measured. */ readonly lodge?: typeof sognefjellet.LODGE;
  /** Lakes among the hills, each with its own height, and the height of the water at a place, far below everything where there is none. A car that gets into one sinks. */ readonly lakes?: { readonly all: readonly strynefjellsvegen.Lake[]; readonly square: number; at(x: number, z: number): number };
  /** The land is bare heath in early summer. So much of a place, 0 to 1, is under the last old snow. */ readonly thawed?: (x: number, z: number) => number;
  /** That heath lies at the sea: grass, heather and smooth rock. */ readonly coast?: boolean;
  /** Stones that were measured, each at its place: x, z and half their width. */ readonly boulders?: readonly (readonly [x: number, z: number, r: number])[];
  /** Where the sun stands, from x to z, where it is not as over the other stages. */ readonly sun?: readonly [x: number, z: number];
  /** How high the mountains around it are, as a share of those around the fjord. */ readonly peaks: number;
}
export interface Course {
  /** In the address of the page and in what is kept of the best run, so it never changes. */ readonly id: string; readonly name: string; /** One line for the menu. */ readonly about: string;
  /** The road goes smoothly through these, in metres; north is -z. */ readonly points: readonly (readonly [x: number, z: number])[];
  /** Rises of the road: place on the stage (0 to 1), half its length in metres, and height. Short steep ones are jumps. */ readonly rises: readonly (readonly [part: number, half: number, high: number])[];
  /** Where the wind has swept the road down to the ice: from and to on the stage. */ readonly swept: readonly (readonly [from: number, to: number])[];
  /** The slowest times for gold, silver and bronze, in seconds. */ readonly medals: readonly [number, number, number];
  /** The land on which it lies, in metres. */ readonly land: Area; /** Left out on the sea ice. */ readonly hills?: Hills;
  /** The road is cut through old snow, metres deep, with walls of it on both sides. See `snow-walls.ts`. */ readonly cut?: boolean;
  /** Height in metres of the ridges where the ice was pressed together, beside the road. */ readonly ridges: number;
  /** From which value of the noise the ice between the drifts is clear: lower is more. */ readonly clear: number;
  /** Metres along the road from one heap of ice to the next. */ readonly heaps: number;
  /** Wind that pushes the car; left out where none does. */ readonly wind?: Wind;
  /** A road of bare asphalt, without snow or ice: its height in metres at places equally far apart from its start to its end, and its bridges and its tunnel, from and to on the stage. */ readonly tar?: {
    /** Who measured it. The licence wants it said wherever it is used. Then road and land are the real ones, and the road follows them exactly; left out where they are invented. */ readonly credit?: string;
    readonly heights: readonly number[]; readonly bridges?: readonly (readonly [from: number, to: number])[]; readonly tunnel?: { readonly from: number; readonly to: number; readonly cavern: Cavern }; /** Where the two times on the way are taken, as shares of the stage, and metres from the finish to the end of the road, where they are not as elsewhere. */ readonly splits?: readonly [number, number]; readonly rest?: number; /** The road ends before the closed mouth of another tunnel. */ readonly shut?: boolean; /** The bridges hang on cables. */ readonly hung?: boolean; /** The bridges are arches of stone, and a low wall of stone stands beside the road wherever it drops away. */ readonly stone?: boolean; /** A rail of steel stands there instead. */ readonly guard?: boolean;
    /** What stands at the edge of a road with `stone`, where a register has it: from and to on the stage, the side (-1 left, 1 right), and what it is made of. Where the land drops away and the register has nothing stand guard stones. */ readonly fences?: readonly (readonly [from: number, to: number, way: number, made: 'stones' | 'concrete' | 'steel'])[];
    /** The road is a narrow one of gravel and not of asphalt, with rows of guard stones: from and to in metres along the road, and the side, -1 left or 1 right. More of them stand where the land drops away. */ readonly gravel?: { readonly guards: readonly (readonly [from: number, to: number, way: number])[] };
  };
}

/** The piece of the frozen fjord, and the larger one in Norway, where slopes need room to come down to the sea. */
export const LAND = { x: -360, z: -720, w: 720, h: 1440 } as const;
const NORWAY = { x: -500, z: -820, w: 1000, h: 1640 } as const;
/** 1 inland, 0 at the border. */
const shore = (x: number, z: number, wide: number) => smooth(4, wide, Math.min(x - NORWAY.x, NORWAY.x + NORWAY.w - x, z - NORWAY.z, NORWAY.z + NORWAY.h - z));

export const COURSES = [
  {
    id: 'frozen-fjord', name: 'Frozen Fjord', about: 'A bit of everything: ploughed snow, bare ice, crests and hairpins.',
    points: [
      [300, 690], [262, 655], [190, 630], [95, 612], [10, 618], [-80, 585], [-180, 596], [-268, 560], [-300, 480], [-262, 405], [-180, 392], [-110, 420], [-40, 385], [-5, 310], [70, 262], [165, 270], [255, 292], [312, 250], [305, 180], [235, 140],
      [150, 168], [70, 130], [-20, 152], [-105, 190], [-205, 182], [-298, 128], [-292, 62], [-215, 34], [-130, 62], [-52, 20], [30, -12], [125, 18], [220, -6], [305, -62], [300, -148], [222, -186], [140, -150], [60, -172], [-15, -142], [-100, -158],
      [-190, -142], [-286, -196], [-306, -280], [-236, -336], [-150, -300], [-72, -342], [20, -318], [112, -352], [206, -330], [298, -392], [292, -478], [205, -520], [110, -488], [25, -536], [-66, -508], [-150, -560], [-232, -600], [-288, -668],
    ],
    rises: [[0.062, 40, 1.9], [0.125, 26, 1.9], [0.19, 55, 3.2], [0.262, 20, 1.5], [0.335, 46, 3], [0.402, 24, 1.9], [0.47, 60, 3.8], [0.536, 20, 1.55], [0.6, 42, 2.8], [0.655, 30, 2.3], [0.72, 55, 3.6], [0.79, 21, 1.6], [0.85, 36, 2.6], [0.905, 24, 1.85]],
    swept: [[0.03, 0.052], [0.145, 0.172], [0.3, 0.32], [0.435, 0.455], [0.565, 0.59], [0.69, 0.706], [0.815, 0.838], [0.925, 0.945]],
    medals: [253, 264, 285], land: LAND, ridges: 3, clear: 0.68, heaps: 62,
  },
  {
    id: 'hardangervidda', name: 'Hardangervidda', about: 'Norway, over the high plateau: fast and open, with long bends and crests that throw the car.',
    points: [
      [-300, 680], [-243, 575], [-272, 470], [-308, 365], [-275, 260], [-240, 155], [-272, 50], [-308, -55], [-275, -160], [-242, -265], [-270, -370], [-305, -470], [-278, -570], [-195, -640], [-95, -645], [-22, -580],
      [5, -485], [-15, -380], [-50, -280], [-18, -175], [25, -70], [-5, 35], [-48, 140], [-22, 245], [18, 350], [-5, 455], [15, 560], [85, 638], [185, 662], [278, 618], [316, 525], [302, 420],
      [305, 310], [272, 205], [228, 100], [255, -5], [298, -110], [265, -215], [220, -320], [245, -425], [292, -530], [288, -660],
    ],
    rises: [[0.046, 44, 2.4], [0.095, 19, 1.75], [0.143, 48, 3], [0.192, 19, 1.75], [0.243, 46, 2.8], [0.325, 75, 4.6], [0.4, 50, 2.8], [0.453, 19, 1.75], [0.503, 48, 3], [0.554, 20, 1.8], [0.625, 75, 4.2], [0.742, 46, 2.8], [0.788, 19, 1.75], [0.84, 48, 3], [0.89, 19, 1.75], [0.94, 46, 2.6]],
    swept: [[0.195, 0.215], [0.44, 0.46], [0.69, 0.705], [0.885, 0.9]],
    medals: [165, 172, 184], land: NORWAY, ridges: 0, clear: 2,
    hills: { height: (x, z) => shore(x, z, 180) * (34 + 20 * rolling(x * 0.0052 + 3, z * 0.0052, 61) + 9 * rolling(x * 0.014, z * 0.014, 62)), woods: 0, line: 0, cabins: 4, cairns: 130, peaks: 1 }, heaps: 74,
  },
  {
    id: 'trollstigen', name: 'Trollstigen', about: 'Norway, up the mountain wall: slow bends one above another, from the fjord to the pass.',
    points: [
      [-300, 230], [-215, 222], [-120, 235], [-30, 215], [60, 228], [150, 212], [235, 222], [272, 190], [238, 158], [150, 150], [75, 166], [0, 142], [-65, 163], [-118, 146], [-120, 104], [-70, 82], [0, 82], [80, 94], [165, 82], [245, 86], [286, 70], [288, 32], [255, 14], [205, 16],
      [150, 14], [95, 20], [40, -8], [88, -56], [160, -62], [240, -52], [292, -90], [268, -140], [185, -135], [105, -128], [20, -142], [-25, -105], [-20, -45], [-60, 0], [-125, 12], [-200, 40], [-262, 15], [-268, -50], [-205, -72], [-130, -65], [-95, -105], [-125, -150], [-205, -142], [-280, -152], [-302, -200], [-262, -235],
      [-180, -215], [-100, -232], [-20, -212], [70, -222], [150, -205], [235, -222], [285, -262], [250, -302], [160, -290], [70, -308], [-20, -290], [-110, -312], [-200, -300], [-290, -330],
    ],
    rises: [[0.045, 24, 1.7], [0.1, 40, 3], [0.17, 22, 1.5], [0.235, 36, 2.8], [0.31, 22, 1.5], [0.375, 40, 3.2], [0.445, 24, 1.7], [0.52, 36, 2.8], [0.6, 24, 1.7], [0.67, 40, 3.2], [0.76, 22, 1.5], [0.84, 40, 3], [0.91, 24, 1.8]],
    swept: [[0.135, 0.15], [0.4, 0.415], [0.64, 0.655], [0.865, 0.885]],
    medals: [230, 240, 258], land: NORWAY, ridges: 0, clear: 2,
    hills: { height: (x, z) => shore(x, z, 190) * (6 + 92 * smooth(330, -400, z) + 16 * smooth(-330, -520, z) + 10 * (rolling(x * 0.008, z * 0.008, 63) - 0.5)), woods: 0.4, line: 42, cabins: 3, cairns: 0, peaks: 1.25 }, heaps: 38,
  },
  {
    id: 'finnskogen', name: 'Finnskogen', about: 'Norway, through the spruce forest: polished ice between the trees. Brake early and let it slide.',
    points: [
      [290, -650], [215, -610], [110, -622], [10, -585], [-90, -612], [-195, -590], [-275, -525], [-262, -430], [-170, -395], [-65, -425], [40, -395], [145, -425], [245, -390], [300, -310], [265, -220], [165, -190], [60, -225], [-45, -195], [-150, -228], [-250, -185], [-300, -95],
      [-245, -10], [-140, 15], [-35, -25], [70, 5], [175, -30], [265, 20], [295, 115], [225, 185], [120, 175], [20, 215], [-85, 185], [-190, 220], [-285, 280], [-295, 385], [-215, 450], [-108, 430], [-28, 460], [-6, 528], [-52, 596], [-150, 635], [-290, 650],
    ],
    rises: [[0.07, 50, 2.2], [0.16, 40, 1.8], [0.27, 60, 2.8], [0.37, 36, 1.7], [0.48, 60, 2.8], [0.575, 40, 1.9], [0.68, 55, 2.6], [0.79, 36, 1.7], [0.9, 50, 2.4]],
    swept: [[0.03, 0.095], [0.12, 0.2], [0.225, 0.315], [0.34, 0.43], [0.455, 0.54], [0.565, 0.655], [0.68, 0.76], [0.785, 0.87], [0.895, 0.965]],
    medals: [219, 229, 247], land: NORWAY, ridges: 0, clear: 2,
    hills: { height: (x, z) => shore(x, z, 150) * (7 + 16 * rolling(x * 0.006 + 1, z * 0.006, 64) + 5 * rolling(x * 0.017, z * 0.017, 65)), woods: 1, line: 99, cabins: 6, cairns: 0, peaks: 0.3 }, heaps: 70,
  },
  {
    id: 'lofoten', name: 'Lofoten', about: 'Norway, around an island under its own peak: from cove to cove, past red cabins and racks of drying cod.',
    points: [
      [300, 640], [240, 595], [252, 510], [308, 430], [288, 335], [222, 285], [232, 200], [298, 130], [308, 35], [245, -25], [228, -115], [288, -195], [304, -290], [246, -365], [244, -455], [288, -545], [240, -632], [145, -650], [55, -602], [-35, -604], [-115, -652],
      [-210, -640], [-284, -570], [-272, -475], [-214, -405], [-226, -315], [-296, -245], [-304, -150], [-240, -90], [-220, 0], [-282, 72], [-304, 165], [-245, 238], [-155, 222], [-65, 222], [-18, 295], [-60, 378], [-150, 405], [-218, 480], [-192, 578], [-90, 640],
    ],
    rises: [[0.055, 28, 1.8], [0.13, 40, 2.8], [0.21, 24, 1.7], [0.3, 44, 3], [0.385, 26, 1.8], [0.47, 50, 3.2], [0.55, 24, 1.7], [0.64, 42, 2.8], [0.72, 26, 1.8], [0.81, 40, 2.8], [0.9, 26, 1.8]],
    swept: [[0.05, 0.075], [0.24, 0.262], [0.415, 0.44], [0.495, 0.52], [0.755, 0.775], [0.845, 0.87]],
    medals: [189, 199, 214], land: NORWAY, ridges: 0, clear: 2,
    hills: { height: (x, z) => shore(x, z, 130) * (4 + 7 * rolling(x * 0.011, z * 0.011, 66)) + 88 * smooth(205, 10, Math.hypot(x - 5, (z + 190) * 0.62)) * (0.72 + 0.5 * rolling(x * 0.02, z * 0.02, 67)), woods: 0, line: 0, cabins: 12, cairns: 0, racks: 210, peaks: 1.4 }, heaps: 52,
  },
  {
    id: 'gudbrandsdalen', name: 'Gudbrandsdalen', about: 'Norway, from the high farms to the floor of the valley: fast, wooded, and downhill at the end.',
    points: [
      [280, -680], [288, -570], [236, -480], [252, -380], [300, -280], [268, -175], [172, -140], [92, -195], [62, -290], [98, -390], [66, -500], [-22, -566], [-128, -558], [-190, -480], [-162, -380], [-92, -285], [-112, -180], [-200, -112], [-282, -30], [-262, 78], [-162, 118], [-58, 66],
      [50, 26], [160, 52], [240, 132], [218, 236], [110, 268], [0, 236], [-110, 252], [-200, 330], [-208, 440], [-120, 506], [-10, 474], [100, 436], [210, 474], [268, 570], [222, 690],
    ],
    rises: [[0.06, 46, 2.8], [0.115, 36, 2.2], [0.176, 20, 1.7], [0.23, 46, 2.8], [0.3, 40, 2.6], [0.38, 20, 1.7], [0.46, 48, 3], [0.56, 20, 1.7], [0.63, 46, 2.8], [0.71, 30, 2], [0.8, 46, 2.8], [0.872, 20, 1.7]],
    swept: [[0.255, 0.28], [0.41, 0.43], [0.665, 0.69], [0.745, 0.77], [0.915, 0.935]],
    medals: [167, 175, 189], land: NORWAY, ridges: 0, clear: 2,
    hills: { height: (x, z) => shore(x, z, 140) * (6 + 74 * smooth(620, -420, z) + 22 * smooth(60, 330, Math.abs(x + 20)) + 8 * (rolling(x * 0.009, z * 0.009, 68) - 0.5)), woods: 0.8, line: 92, cabins: 9, cairns: 0, peaks: 0.7 }, heaps: 72,
  },
  {
    id: 'mjosa', name: 'Mjøsa', about: 'Norway, on the largest lake: a road swept down to the ice, from shore to shore. Nothing holds, so plan ahead.',
    points: [
      [-180, 690], [-188, 565], [-118, 458], [10, 424], [140, 448], [248, 400], [290, 292], [228, 188], [196, 80], [236, -30], [200, -140], [92, -188], [-40, -172], [-140, -90], [-160, 40], [-150, 150], [-178, 225], [-232, 252], [-288, 215], [-310, 130], [-306, 30], [-290, -70], [-300, -190],
      [-230, -290], [-110, -312], [20, -296], [140, -300], [250, -345], [294, -450], [226, -545], [105, -562], [-15, -524], [-130, -540], [-240, -640],
    ],
    rises: [[0.09, 50, 1.6], [0.22, 60, 2], [0.36, 50, 1.6], [0.49, 60, 2], [0.63, 50, 1.6], [0.76, 60, 2], [0.89, 50, 1.6]],
    swept: [[0.02, 0.2], [0.22, 0.42], [0.44, 0.61], [0.63, 0.81], [0.83, 0.97]],
    medals: [170, 179, 194], land: NORWAY, ridges: 1.6, clear: 0.48,
    hills: { height: (x, z) => shore(x, z, 120) * 20 * smooth(0.25, 0.9, smooth(235, 400, Math.abs(x) + 70 * (rolling(z * 0.007, 2, 69) - 0.5)) + smooth(620, 760, Math.abs(z))) + 15 * smooth(112, 35, Math.hypot(x - 25, z)), woods: 1, line: 99, cabins: 4, cairns: 0, lake: true, peaks: 0.35 }, heaps: 66,
  },
  {
    id: 'atlantic-road', name: 'Atlantic Road', about: 'Norway, the real road from island to island, measured from the air: flat out on bare asphalt over four bridges, and one of them goes up into the sky. Brown heath, red and white houses, and the mountains of Romsdal behind them. Gusts from the sea push the car.',
    points: POINTS, rises: [], swept: [],
    medals: [104, 109, 118], land: SKERRIES, ridges: 1.2, clear: 0.6, tar: { credit: ATTRIBUTION, heights: HEIGHTS, bridges: BRIDGES },
    // An afternoon late in the winter: the sun stands in the south-west, over the mountains.
    hills: { height: heightOf, ocean: depthOf, around: atlantic.MOUNTAINS, islands: atlantic.ISLANDS, thawed: atlantic.snowAt, coast: true, found: { houses: atlantic.HOUSES, trees: atlantic.TREES, racks: [], ...ASHORE }, sun: [0.54, 0.84], woods: 0, line: 0, cabins: 0, cairns: 0, peaks: 1 }, heaps: 46,
    // From the sea, as its waves come.
    wind: { x: 0.99, z: 0.141, calm: 7, gust: 20 },
  },
  {
    id: 'vallavik', name: 'Vallavik', about: 'Norway, through the mountain: asphalt along the fjord, into the tunnel, around a lit pillar of rock in a blue cavern, and out onto a bridge that hangs high over the water.',
    points: vallavik.POINTS, rises: [[0.1, 24, 1.3], [0.27, 26, 1.4], [0.845, 24, 1.2], [0.95, 26, 1.4]], swept: [],
    medals: [115, 121, 130], land: vallavik.LAND, ridges: 0, clear: 2, tar: { heights: vallavik.HEIGHTS, tunnel: { ...vallavik.TUNNEL, cavern: vallavik.CAVERN }, bridges: [vallavik.BRIDGE], hung: true },
    hills: { height: vallavik.heightOf, ocean: vallavik.depthOf, fjord: true, woods: 0.8, line: 62, cabins: 3, cairns: 0, peaks: 1.1 }, heaps: 36,
  },
  {
    id: 'vallavik-rv13', name: 'Vallavik Rv13', about: 'Norway, the real tunnels and the real Hardanger Bridge, as the road register and the measurements from the air have them: along the fjord, 1.3 km through the mountain, around the lit pillar in the blue cavern, and out onto a bridge of 1,380 m.',
    points: real.POINTS, rises: [], swept: [],
    medals: [101, 104, 112], land: real.LAND, ridges: 0, clear: 2, tar: { credit: real.ATTRIBUTION, heights: real.HEIGHTS, tunnel: { ...real.TUNNEL, cavern: real.CAVERN }, bridges: [real.BRIDGE], hung: true, splits: real.SPLITS, rest: real.REST, shut: true },
    hills: { height: real.heightOf, ocean: real.depthOf, plain: real.openFjord, fjord: true, ferry: real.FERRY, around: real.MOUNTAINS, steep: real.steepAt, sun: [-0.45, 0.89], woods: 0.8, line: 560, reach: 150, cabins: 0, cairns: 0, peaks: 1 }, heaps: 18,
  },
  {
    id: 'trollstigen-rv63', name: 'Trollstigen Rv63', about: 'Norway, the real road up the wall, measured from the air: eleven hairpins, between guard stones, and a bridge of stone in the spray of Stigfossen.',
    points: trollstigen.POINTS, rises: [], swept: [],
    medals: [316, 332, 360], land: trollstigen.LAND, ridges: 0, clear: 2, tar: { credit: trollstigen.ATTRIBUTION, heights: trollstigen.HEIGHTS, bridges: [trollstigen.BRIDGE], stone: true, fences: trollstigen.FENCES },
    hills: { height: trollstigen.heightOf, around: trollstigen.MOUNTAINS, steep: trollstigen.steepAt, river: trollstigen.RIVER, sun: [-0.45, -0.89], woods: 0.55, line: 440, cabins: 0, cairns: 0, peaks: 1 }, heaps: 60,
  },
  {
    id: 'ornevegen', name: 'Ørnevegen', about: 'Norway, the real Eagle Road, measured from the air: past the viewpoint at Ørnesvingen and down eleven hairpins to the shore of the Geirangerfjord, with the Seven Sisters across the water.',
    points: ornevegen.POINTS, rises: [], swept: [],
    medals: [332, 350, 378], land: ornevegen.LAND, ridges: 0, clear: 2, tar: { credit: ornevegen.ATTRIBUTION, heights: ornevegen.HEIGHTS, stone: true },
    hills: { height: ornevegen.heightOf, ocean: ornevegen.depthOf, fjord: true, around: ornevegen.MOUNTAINS, steep: ornevegen.steepAt, river: ornevegen.RIVER, afar: { falls: ornevegen.FALLS, houses: ornevegen.HOUSES }, sun: [-0.12, 0.99], woods: 0.8, line: 760, reach: 260, open: [[ornevegen.VIEWPOINT.x, ornevegen.VIEWPOINT.z, 17], /* The cabins at Grande stand on an open field. */ [275, 620, 60], ...ornevegen.GRANDE.map((h) => [h.x, h.z, Math.hypot(h.w, h.d) / 2 + 3] as const)], found: { houses: ornevegen.GRANDE, trees: [], racks: [], ...ASHORE, snowy: true }, finer: ornevegen.CLIFF, beyond: ornevegen.BEYOND, own: ornevegen.GROUND, cabins: 0, cairns: 0, peaks: 1 }, heaps: 60,
  },
  {
    id: 'hamnoy', name: 'Hamnøy', about: 'Norway, the real E10 in Lofoten, measured from the air: from island to island over calm water, past red cabins on posts and racks of cod, under the peaks of Reine.',
    points: hamnoy.POINTS, rises: [], swept: [],
    medals: [213, 224, 243], land: hamnoy.LAND, ridges: 0, clear: 2, tar: { credit: hamnoy.ATTRIBUTION, heights: hamnoy.HEIGHTS, bridges: hamnoy.BRIDGES },
    // At noon in February it stands low in the south: over the open sea to the left.
    hills: { height: hamnoy.heightOf, ocean: hamnoy.depthOf, plain: hamnoy.openSea, fjord: true, still: true, around: hamnoy.PEAKS, joint: hamnoy.joint, steep: hamnoy.steepAt, found: { houses: hamnoy.HOUSES, trees: hamnoy.TREES, racks: hamnoy.RACKS, quays: [...hamnoy.QUAYS, ...hamnoy.FRONTS], planks: hamnoy.planks, footbridges: hamnoy.FOOTBRIDGES, floats: hamnoy.FLOATS }, sun: [-0.94, -0.34], woods: 0, line: 0, cabins: 0, cairns: 0, peaks: 1 }, heaps: 75,
  },
  {
    id: 'bergsbotn', name: 'Bergsbotn', about: 'Norway, the real Fv862 on Senja, measured from the air: down past the viewpoint in wide bends to the head of the Bergsfjord, and fast along its shore under the mountains.',
    points: bergsbotn.POINTS, rises: [], swept: [],
    medals: [230, 241, 259], land: bergsbotn.LAND, ridges: 0, clear: 2, tar: { credit: bergsbotn.ATTRIBUTION, heights: bergsbotn.HEIGHTS, guard: true },
    hills: { height: bergsbotn.heightOf, ocean: bergsbotn.depthOf, plain: bergsbotn.openSea, fjord: true, still: true, around: bergsbotn.MOUNTAINS, beyond: bergsbotn.BEYOND, steep: bergsbotn.steepAt, grown: bergsbotn.grown, river: bergsbotn.RIVER, open: [[-16, 1560, 22]], found: { houses: bergsbotn.HOUSES, trees: [], racks: [], ...ASHORE, deck: bergsbotn.DECK }, lamps: [3870, 6640, 45], sun: [-0.95, 0.05], woods: 1, line: 600, reach: 330, cabins: 0, cairns: 0, peaks: 1 }, heaps: 75,
  }, {
    id: 'sognefjellet', name: 'Sognefjellet', about: 'Norway, the real road over the top of Sognefjellet, measured from the air: bare asphalt between walls of ploughed snow up to nearly four metres high, along a frozen lake and towards the peaks of Smørstabbtindane.',
    points: sognefjellet.POINTS, rises: [], swept: [],
    medals: [203, 212, 228], land: sognefjellet.LAND, ridges: 0, clear: 2, cut: true, tar: { credit: sognefjellet.ATTRIBUTION, heights: sognefjellet.HEIGHTS },
    hills: { height: sognefjellet.heightOf, around: sognefjellet.MOUNTAINS, finer: sognefjellet.PEAKS, steep: sognefjellet.steepAt, heath: sognefjellet.heathAt, lodge: sognefjellet.LODGE, sun: [0.8, 0.6], woods: 0, line: 0, cabins: 0, cairns: 0, peaks: 1 }, heaps: 38,
  },
  {
    id: 'strynefjellsvegen', name: 'Gamle Strynefjellsvegen', about: 'Norway, the real old road over the mountain, measured from the air: narrow and of loose gravel, between rows of guard stones and along lakes in which the last snow lies mirrored.',
    points: strynefjellsvegen.POINTS, rises: [], swept: [],
    medals: [231, 242, 260], land: strynefjellsvegen.LAND, ridges: 0, clear: 2, tar: { credit: strynefjellsvegen.ATTRIBUTION, heights: strynefjellsvegen.HEIGHTS, gravel: { guards: strynefjellsvegen.GUARDS } },
    hills: { height: strynefjellsvegen.heightOf, around: strynefjellsvegen.MOUNTAINS, steep: strynefjellsvegen.steepAt, lakes: { all: strynefjellsvegen.LAKES, square: strynefjellsvegen.SQUARE, at: strynefjellsvegen.waterAt }, thawed: strynefjellsvegen.snowAt, boulders: strynefjellsvegen.BOULDERS, sun: [-0.5, 0.87], woods: 0, line: 0, cabins: 0, cairns: 0, peaks: 1 }, heaps: 55,
  },
] as const satisfies readonly Course[];
export type CourseId = (typeof COURSES)[number]['id'];
/** The stage that somebody asked for, or the first one. */
export const courseId = (v: string | null): CourseId => COURSES.find((c) => c.id === v)?.id ?? COURSES[0].id;
