import { BEAR, CATCH, DT, GRAVITY, JUMP, RECOVERY } from './constants';
import { directionToWorld, fishPose, floePose, floeTop, floeVelocityAt, outOfReach, toLocal, toWorld, type Course, type Floe } from './course';
import { clamp, headingOf, lerp, turnTowards, wrapAngle, type Point, type Vec3 } from './math';
import { createScore, recordCatch, recordProgress, type Score } from '../session/score';
import { edgeInfo, FLOE_SHAPES } from './shapes';

/** Everything the player can ask for in one tick. Directions are in world space. */
export interface Controls {
  moveX: number;
  moveZ: number;
  walk: boolean;
  /** Launch heading and elevation. */
  aimYaw: number;
  aimPitch: number;
  /** Held to charge; releasing launches. */
  charge: boolean;
  /** Abandons the current charge. */
  cancel: boolean;
  /** True for the single tick in which the catch button was pressed. */
  catch: boolean;
  climb: boolean;
}

export const idleControls = (): Controls => ({
  moveX: 0, moveZ: 0, walk: false, aimYaw: 0, aimPitch: JUMP.defaultAngle, charge: false, cancel: false, catch: false, climb: false,
});

export type BearMode = 'ice' | 'air' | 'swim' | 'climb';

export interface Bear {
  mode: BearMode;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  /** Direction of the current jump; the bear turns towards it in the air. */
  launchYaw: number;
  /** Floe carrying the bear, or -1. `local` is the position on it. */
  floe: number;
  local: Point;
  /** 0..1 while charging, otherwise -1. */
  charge: number;
  /** A cancelled charge must be released before a new one starts. */
  chargeLocked: boolean;
  catchTime: number;
  catchCooldown: number;
  climb: { time: number; from: Point; to: Point };
}

export type GameEvent =
  | { type: 'launch' | 'splash' | 'climb'; position: Vec3 }
  | { type: 'land'; position: Vec3; floe: number; inset: number }
  | { type: 'catch'; position: Vec3; fish: number; points: number }
  | { type: 'end'; outcome: Outcome };

export type Outcome = 'arrived' | 'exhausted';

export interface GameState {
  tick: number;
  outcome: Outcome | null;
  bear: Bear;
  energy: number;
  /** How much faster than usual the water takes energy; left out when it does not. */
  cold?: number;
  caught: boolean[];
  score: Score;
  /** Events of the latest tick only. */
  events: GameEvent[];
}

export const timeOf = (state: GameState) => state.tick * DT;

/** What a later crossing of a journey begins with. */
export interface Beginning { readonly streak?: number; readonly cold?: number }

export function createGame(course: Course, { streak = 0, cold }: Beginning = {}): GameState {
  const first = course.floes[0]!, pose = floePose(first, 0);
  const position = { x: pose.x, y: floeTop(first), z: pose.z };
  return {
    tick: 0,
    outcome: null,
    bear: {
      mode: 'ice', position, velocity: { x: 0, y: 0, z: 0 }, yaw: 0, launchYaw: 0, floe: 0, local: { x: 0, z: 0 },
      charge: -1, chargeLocked: false, catchTime: 0, catchCooldown: 0, climb: { time: 0, from: { x: 0, z: 0 }, to: { x: 0, z: 0 } },
    },
    energy: RECOVERY.energy,
    ...(cold === undefined ? {} : { cold }),
    caught: course.fish.map(() => false),
    score: { ...createScore(position.z), streak },
    events: [],
  };
}

export const chargeSpeed = (charge: number) => lerp(JUMP.minSpeed, JUMP.maxSpeed, clamp(charge, 0, 1));

/** Velocity at take-off: the chosen jump plus the motion of the ice underneath. */
export function launchVelocity(floe: Floe, t: number, from: Point, charge: number, yaw: number, pitch: number): Vec3 {
  const angle = clamp(pitch, JUMP.minAngle, JUMP.maxAngle), speed = chargeSpeed(charge), ice = floeVelocityAt(floe, t, from.x, from.z);
  return { x: ice.x + Math.sin(yaw) * Math.cos(angle) * speed, y: Math.sin(angle) * speed, z: ice.z + Math.cos(yaw) * Math.cos(angle) * speed };
}

export type AirResult = { type: 'flying' } | { type: 'water' } | { type: 'landed'; floe: number; local: Point; inset: number };

/** The top of the highest ice there is. */
const HIGHEST = Math.max(BEAR.swimHeight + 1e-9, ...Object.values(FLOE_SHAPES).map(({ top }) => top));

/**
 * One tick of flight, shared by the game and the jump preview. `t` is the time at the start of the tick.
 * Landing is swept: the crossing with the ice top is evaluated at its own moment, with the floe where it is then.
 */
export function stepAir(course: Course, t: number, position: Vec3, velocity: Vec3): AirResult {
  const fromX = position.x, fromY = position.y, fromZ = position.z;
  position.x += velocity.x * DT;
  position.y += velocity.y * DT - (GRAVITY * DT * DT) / 2;
  position.z += velocity.z * DT;
  velocity.y -= GRAVITY * DT;

  // Above all ice nothing can happen, and that is most of a jump.
  if (position.y >= HIGHEST) return { type: 'flying' };
  for (const floe of course.floes) {
    const { outline, top } = FLOE_SHAPES[floe.model];
    // Ice that cannot drift to where the bear is does nothing to it, and there is no need to work out how it lies. The metre more is for one tick of flight and for `edgeInfo`, which measures short outside a corner.
    if (position.y >= top || outOfReach(floe, position.x, position.z, JUMP.edgeForgiveness + 1)) continue;
    if (fromY >= top && position.y < top) {
      const f = (fromY - top) / (fromY - position.y);
      const pose = floePose(floe, t + f * DT);
      const local = toLocal(pose, lerp(fromX, position.x, f), lerp(fromZ, position.z, f));
      const { inset } = edgeInfo(outline, local.x, local.z);
      if (inset >= -JUMP.edgeForgiveness) return { type: 'landed', floe: floe.id, local, inset };
    }
    if (position.y < top) {
      // Too low for the top: the side of the ice stops the bear and it drops into the water.
      const pose = floePose(floe, t + DT), local = toLocal(pose, position.x, position.z), edge = edgeInfo(outline, local.x, local.z);
      const depth = edge.inset + JUMP.edgeForgiveness;
      if (depth > 0) {
        const n = directionToWorld(pose, edge.nx, edge.nz), ice = floeVelocityAt(floe, t + DT, position.x, position.z);
        position.x -= n.x * depth;
        position.z -= n.z * depth;
        const into = (velocity.x - ice.x) * n.x + (velocity.z - ice.z) * n.z;
        if (into > 0) { velocity.x -= n.x * into; velocity.z -= n.z * into; }
      }
    }
  }
  return position.y <= BEAR.swimHeight ? { type: 'water' } : { type: 'flying' };
}

export interface JumpPrediction {
  path: Vec3[];
  end: Vec3;
  floe: number;
  /** Distance inside the edge at touchdown; -Infinity for water. */
  inset: number;
  verdict: 'safe' | 'uncertain' | 'water';
  flightTime: number;
}

/** Flies the real jump ahead of time. */
export function predictJump(course: Course, t: number, floe: Floe, from: Vec3, charge: number, yaw: number, pitch: number): JumpPrediction {
  const position = { ...from }, velocity = launchVelocity(floe, t, from, charge, yaw, pitch), path = [{ ...position }];
  for (let i = 0; i < 600; i++) {
    const result = stepAir(course, t + i * DT, position, velocity);
    if (result.type === 'landed') {
      const target = course.floes[result.floe]!, p = toWorld(floePose(target, t + (i + 1) * DT), result.local.x, result.local.z);
      const end = { x: p.x, y: floeTop(target), z: p.z };
      path.push(end);
      return { path, end, floe: result.floe, inset: result.inset, flightTime: (i + 1) * DT,
        verdict: result.inset >= JUMP.uncertainMargin ? 'safe' : 'uncertain' };
    }
    path.push({ ...position });
    if (result.type === 'water') return { path, end: { ...position }, floe: -1, inset: -Infinity, verdict: 'water', flightTime: (i + 1) * DT };
  }
  throw new Error('A jump did not come down');
}

/** Preview of the jump that releasing now would make, or null when the bear is not charging. */
export function previewJump(course: Course, state: GameState, aimYaw: number, aimPitch: number): JumpPrediction | null {
  const { bear } = state;
  if (bear.mode !== 'ice' || bear.charge < 0) return null;
  return predictJump(course, timeOf(state), course.floes[bear.floe]!, bear.position, bear.charge, aimYaw, aimPitch);
}

export const mouthOf = (position: Vec3, yaw: number): Vec3 =>
  ({ x: position.x + Math.sin(yaw) * BEAR.mouthForward, y: position.y + BEAR.mouthUp, z: position.z + Math.cos(yaw) * BEAR.mouthForward });

/** Smallest distance between two points that each move in a straight line during the tick. */
export function sweptDistance(a0: Vec3, a1: Vec3, b0: Vec3, b1: Vec3): number {
  const rx = b0.x - a0.x, ry = b0.y - a0.y, rz = b0.z - a0.z;
  const dx = b1.x - a1.x - rx, dy = b1.y - a1.y - ry, dz = b1.z - a1.z - rz;
  const length = dx * dx + dy * dy + dz * dz;
  const f = length > 0 ? clamp(-(rx * dx + ry * dy + rz * dz) / length, 0, 1) : 0;
  return Math.hypot(rx + dx * f, ry + dy * f, rz + dz * f);
}

/** Nearest floe the swimming bear can climb, or -1. */
export function climbTarget(course: Course, state: GameState): number {
  if (state.bear.mode !== 'swim') return -1;
  let best = -1, reach = -RECOVERY.climbReach;
  for (const floe of course.floes) {
    const local = toLocal(floePose(floe, timeOf(state)), state.bear.position.x, state.bear.position.z);
    const { inset } = edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z);
    if (inset > reach) { reach = inset; best = floe.id; }
  }
  return best;
}

/** Advances the game by one fixed tick. Same course, same controls: same result. */
export function stepGame(course: Course, state: GameState, controls: Controls): void {
  state.events = [];
  if (state.outcome) return;
  const { bear } = state, t = timeOf(state), next = t + DT;
  const before = { ...bear.position }, yawBefore = bear.yaw;
  if (!controls.charge) bear.chargeLocked = false;

  switch (bear.mode) {
    case 'ice': stepIce(course, state, controls, t); break;
    case 'air': flyAndTouch(course, state, t); break;
    case 'swim': stepSwim(course, state, controls, next); break;
    case 'climb': stepClimb(course, state, next); break;
  }
  updateCatch(course, state, controls, before, yawBefore, t);

  if (bear.mode === 'swim') state.energy = Math.max(0, state.energy - DT * (state.cold ?? 1));
  else if (bear.mode === 'ice') state.energy = Math.min(RECOVERY.energy, state.energy + RECOVERY.regain * DT);
  state.tick++;

  if (bear.mode === 'ice') {
    recordProgress(state.score, bear.position.z);
    if (bear.floe === course.floes.length - 1) finish(state, 'arrived');
  } else if (bear.mode === 'swim' && state.energy === 0) finish(state, 'exhausted');
}

function finish(state: GameState, outcome: Outcome) {
  state.outcome = outcome;
  state.events.push({ type: 'end', outcome });
}

function placeOnFloe(bear: Bear, floe: Floe, t: number) {
  const p = toWorld(floePose(floe, t), bear.local.x, bear.local.z);
  bear.position = { x: p.x, y: floeTop(floe), z: p.z };
}

function moveVector(controls: Controls): { x: number; z: number; size: number } {
  const size = Math.hypot(controls.moveX, controls.moveZ);
  return size > 1 ? { x: controls.moveX / size, z: controls.moveZ / size, size: 1 } : { x: controls.moveX, z: controls.moveZ, size };
}

function stepIce(course: Course, state: GameState, controls: Controls, t: number) {
  const { bear } = state, floe = course.floes[bear.floe]!;
  if (controls.cancel && bear.charge >= 0) { bear.charge = -1; bear.chargeLocked = controls.charge; }

  if (bear.charge >= 0 && !controls.charge) {
    bear.velocity = launchVelocity(floe, t, bear.position, bear.charge, controls.aimYaw, controls.aimPitch);
    bear.launchYaw = wrapAngle(controls.aimYaw);
    bear.mode = 'air';
    bear.floe = -1;
    bear.charge = -1;
    state.events.push({ type: 'launch', position: { ...bear.position } });
    flyAndTouch(course, state, t);
    return;
  }
  if (controls.charge && !bear.chargeLocked) bear.charge = Math.min(1, Math.max(0, bear.charge) + DT / JUMP.chargeTime);

  const move = moveVector(controls), charging = bear.charge >= 0;
  const speed = controls.walk || charging ? BEAR.walkSpeed : BEAR.runSpeed;
  const pose = floePose(floe, t), after = floePose(floe, t + DT);
  // Move in world directions, then store the position on the floe so the ice carries the bear.
  bear.local.x += (move.x * pose.cos - move.z * pose.sin) * speed * DT;
  bear.local.z += (move.x * pose.sin + move.z * pose.cos) * speed * DT;
  const edge = edgeInfo(FLOE_SHAPES[floe.model].outline, bear.local.x, bear.local.z);
  if (edge.inset < 0) {
    const pull = Math.min(-edge.inset, JUMP.scrambleSpeed * DT);
    bear.local.x += edge.nx * pull;
    bear.local.z += edge.nz * pull;
  }
  placeOnFloe(bear, floe, t + DT);
  bear.velocity = { x: move.x * speed, y: 0, z: move.z * speed };
  bear.yaw = wrapAngle(bear.yaw + after.yaw - pose.yaw);
  if (charging) bear.yaw = turnTowards(bear.yaw, controls.aimYaw, BEAR.turnRate * DT);
  else if (move.size > 0.05) bear.yaw = turnTowards(bear.yaw, headingOf(move.x, move.z), BEAR.turnRate * DT);
}

function flyAndTouch(course: Course, state: GameState, t: number) {
  const { bear } = state, result = stepAir(course, t, bear.position, bear.velocity);
  bear.yaw = turnTowards(bear.yaw, bear.launchYaw, BEAR.turnRate * DT);
  if (result.type === 'landed') {
    bear.mode = 'ice';
    bear.floe = result.floe;
    bear.local = result.local;
    bear.velocity = { x: 0, y: 0, z: 0 };
    placeOnFloe(bear, course.floes[result.floe]!, t + DT);
    state.events.push({ type: 'land', position: { ...bear.position }, floe: result.floe, inset: result.inset });
  } else if (result.type === 'water') {
    bear.mode = 'swim';
    bear.position.y = BEAR.swimHeight;
    bear.velocity = { x: 0, y: 0, z: 0 };
    state.score.streak = 0;
    state.events.push({ type: 'splash', position: { ...bear.position, y: 0 } });
  }
}

function stepSwim(course: Course, state: GameState, controls: Controls, next: number) {
  const { bear } = state;
  const target = controls.climb ? climbTarget(course, state) : -1;
  if (target >= 0) {
    const floe = course.floes[target]!, outline = FLOE_SHAPES[floe.model].outline;
    const from = toLocal(floePose(floe, timeOf(state)), bear.position.x, bear.position.z), to = { ...from };
    // Walk the goal inwards until it is clear of every edge.
    for (let i = 0; i < 40; i++) {
      const edge = edgeInfo(outline, to.x, to.z), missing = RECOVERY.climbInset - edge.inset;
      if (missing <= 1e-6) break;
      to.x += edge.nx * missing;
      to.z += edge.nz * missing;
    }
    bear.mode = 'climb';
    bear.floe = target;
    bear.velocity = { x: 0, y: 0, z: 0 };
    bear.climb = { time: 0, from, to };
    state.events.push({ type: 'climb', position: { ...bear.position } });
    stepClimb(course, state, next);
    return;
  }
  const move = moveVector(controls);
  bear.velocity = { x: move.x * BEAR.swimSpeed, y: 0, z: move.z * BEAR.swimSpeed };
  bear.position.x += bear.velocity.x * DT;
  bear.position.z += bear.velocity.z * DT;
  if (move.size > 0.05) bear.yaw = turnTowards(bear.yaw, headingOf(move.x, move.z), BEAR.turnRate * 0.5 * DT);
  for (const floe of course.floes) {
    const pose = floePose(floe, next), local = toLocal(pose, bear.position.x, bear.position.z);
    const edge = edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z), depth = edge.inset + RECOVERY.bodyClearance;
    if (depth > 0) {
      // Flight allows the bear closer to the ice than swimming does, so ease it out instead of jumping.
      const n = directionToWorld(pose, edge.nx, edge.nz), push = Math.min(depth, JUMP.scrambleSpeed * DT);
      bear.position.x -= n.x * push;
      bear.position.z -= n.z * push;
    }
  }
}

function stepClimb(course: Course, state: GameState, next: number) {
  const { bear } = state, { climb } = bear, floe = course.floes[bear.floe]!;
  climb.time = Math.min(RECOVERY.climbTime, climb.time + DT);
  const u = climb.time / RECOVERY.climbTime, smooth = (a: number, b: number) => { const s = clamp((u - a) / (b - a), 0, 1); return s * s * (3 - 2 * s); };
  const along = smooth(0.3, 1), up = smooth(0, 0.7);
  bear.local = { x: lerp(climb.from.x, climb.to.x, along), z: lerp(climb.from.z, climb.to.z, along) };
  const pose = floePose(floe, next), p = toWorld(pose, bear.local.x, bear.local.z);
  const facing = directionToWorld(pose, climb.to.x - climb.from.x, climb.to.z - climb.from.z);
  bear.position = { x: p.x, y: lerp(BEAR.swimHeight, floeTop(floe), up), z: p.z };
  bear.yaw = turnTowards(bear.yaw, headingOf(facing.x, facing.z), BEAR.turnRate * DT);
  if (climb.time >= RECOVERY.climbTime - 1e-9) { bear.mode = 'ice'; bear.position.y = floeTop(floe); }
}

function updateCatch(course: Course, state: GameState, controls: Controls, before: Vec3, yawBefore: number, t: number) {
  const { bear } = state;
  bear.catchCooldown = Math.max(0, bear.catchCooldown - DT);
  if (bear.mode !== 'air') { bear.catchTime = 0; return; }
  if (controls.catch && bear.catchCooldown === 0) { bear.catchTime = CATCH.window; bear.catchCooldown = CATCH.cooldown; }
  if (bear.catchTime <= 0) return;
  bear.catchTime -= DT;
  const from = mouthOf(before, yawBefore), to = mouthOf(bear.position, bear.yaw);
  for (const fish of course.fish) {
    if (state.caught[fish.id]) continue;
    const a = fishPose(fish, t), b = fishPose(fish, t + DT);
    if (a.phase !== 'leap' || b.phase !== 'leap' || b.y < 0) continue;
    if (sweptDistance(from, to, a, b) > CATCH.reach) continue;
    // The other fish of this gap is frightened off.
    for (const other of course.fish) if (other.gap === fish.gap) state.caught[other.id] = true;
    const points = recordCatch(state.score);
    state.events.push({ type: 'catch', position: { x: b.x, y: b.y, z: b.z }, fish: fish.id, points });
  }
}
