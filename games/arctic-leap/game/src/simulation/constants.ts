/** Tuning values. Metres, seconds, radians; Y up, +Z forward, water at height zero. */
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const GRAVITY = 9.81;

export const BEAR = {
  /** Speeds the factory `walk` and `run` clips were authored for. */
  walkSpeed: 0.39,
  runSpeed: 1.85,
  swimSpeed: 1.1,
  turnRate: 9,
  /** Height of the bear's origin (between the paws) while swimming. */
  swimHeight: -0.35,
  /** Mouth position relative to the origin: forward, up. */
  mouthForward: 0.55,
  mouthUp: 0.55,
};

export const JUMP = {
  chargeTime: 1.1,
  minSpeed: 2.4,
  /** High enough that a full charge overshoots most floes, so the charge has to be chosen. */
  maxSpeed: 9,
  minAngle: (25 * Math.PI) / 180,
  maxAngle: (65 * Math.PI) / 180,
  defaultAngle: (45 * Math.PI) / 180,
  /** A landing this far outside the edge is still scrambled onto the ice. */
  edgeForgiveness: 0.25,
  /** Landings closer to the edge than this are previewed as uncertain. */
  uncertainMargin: 0.25,
  scrambleSpeed: 2.2,
};

export const CATCH = { window: 0.35, cooldown: 0.5, reach: 0.75 };

export const RECOVERY = {
  energy: 15,
  /** Energy regained per second on ice. */
  regain: 0.5,
  climbReach: 0.95,
  /** Length of the factory `climb` clip: 40 intervals at 24 fps. */
  climbTime: 40 / 24,
  climbInset: 0.5,
  /** Distance kept between the bear's centre and the ice edge in the water. */
  bodyClearance: 0.45,
};

export const FISH = {
  /** Length of the factory `leap` clip: 29 intervals at 24 fps. */
  leapTime: 29 / 24,
  cueTime: 1,
  startDepth: -0.2,
  swimDepth: -0.55,
};

export const SCORE = { commonFish: 10, maxStreak: 4, perMetre: 1 };
