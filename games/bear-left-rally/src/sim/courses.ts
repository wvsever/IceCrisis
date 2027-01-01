/**
 * The stages as data: where each road goes, where it rises, and where the wind has swept it bare. `stage.ts` makes the land from it.
 * The first lies on a frozen fjord and goes around the icebreaker. The others lie in Norway: they have the character of the place whose name they carry, but the roads are invented and follow no real one.
 * A new stage is one more entry here; `tests/courses.test.ts` says whether it can be driven.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import type { Area } from '../../../../arctic-engine/sim/ground.ts';

/** What makes a stage of the Norwegian kind: hills instead of sea ice, and what grows and stands on them. */
export interface Hills {
  /** Height of the land in metres over the frozen sea, without drifts and road. It has to come down to 0 at the border of the land. */ height(x: number, z: number): number;
  /** Spruces: how densely they stand, 0 to 1, and the height of the land above which none grow. */ readonly woods: number; readonly line: number;
  /** Cabins near the road, and metres along the road between two cairns with a red T. */ readonly cabins: number; readonly cairns: number;
  /** How high the mountains around it are, as a share of those around the fjord. */ readonly peaks: number;
}
export interface Course {
  /** In the address of the page and in what is kept of the best run, so it never changes. */ readonly id: string; readonly name: string; /** One line for the menu. */ readonly about: string;
  /** The road goes smoothly through these, in metres; north is -z. */ readonly points: readonly (readonly [x: number, z: number])[];
  /** Rises of the road: place on the stage (0 to 1), half its length in metres, and height. Short steep ones are jumps. */ readonly rises: readonly (readonly [part: number, half: number, high: number])[];
  /** Where the wind has swept the road down to the ice: from and to on the stage. */ readonly swept: readonly (readonly [from: number, to: number])[];
  /** The slowest times for gold, silver and bronze, in seconds. */ readonly medals: readonly [number, number, number];
  /** The land on which it lies, in metres. */ readonly land: Area; /** Left out on the sea ice. */ readonly hills?: Hills;
  /** Height in metres of the ridges where the ice was pressed together, beside the road. */ readonly ridges: number;
  /** From which value of the noise the ice between the drifts is clear: lower is more. */ readonly clear: number;
  /** Metres along the road from one heap of ice to the next. */ readonly heaps: number;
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
    medals: [163, 170, 183], land: NORWAY, ridges: 0, clear: 2,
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
] as const satisfies readonly Course[];
export type CourseId = (typeof COURSES)[number]['id'];
/** The stage that somebody asked for, or the first one. */
export const courseId = (v: string | null): CourseId => COURSES.find((c) => c.id === v)?.id ?? COURSES[0].id;
