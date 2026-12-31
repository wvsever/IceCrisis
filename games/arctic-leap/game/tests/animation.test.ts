import { AnimationClip, Object3D, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { expect, test } from 'vitest';
import { groundSpeed, sampleGroundStride, strideOver } from '../src/feedback/moments';
import { BearAnimation, climbLead, flightPitch, MAX_FLIGHT_PITCH, REACH, smoothFlightPitch } from '../src/rendering/animation';
import { BEAR, CATCH, DT, RECOVERY } from '../src/simulation/constants';
import { createGame, stepGame, type Bear } from '../src/simulation/simulation';
import { defaultCourse } from './helpers';

/** Every clip holds its own marker at 1, so the markers show the weights in use; x shows the clip's own progress. */
const LENGTHS = { idle: 4, walk: 26 / 24, run: 13 / 24, crouch: 14 / 24, launch: 9 / 24, airborne: 1, catch: 14 / 24, land: 20 / 24, swim: 32 / 24, climb: 40 / 24 };
type Clip = keyof typeof LENGTHS;

function setup() {
  const model = new Object3D(), markers = {} as Record<Clip, Object3D>;
  for (const name of Object.keys(LENGTHS) as Clip[]) { markers[name] = new Object3D(); markers[name].name = `m_${name}`; model.add(markers[name]); }
  model.animations = (Object.entries(LENGTHS) as [Clip, number][]).map(([name, length]) => new AnimationClip(name, length, [
    new VectorKeyframeTrack(`m_${name}.position`, [0, length], [0, 1, 0, 1, 1, 0]), new QuaternionKeyframeTrack(`m_${name}.quaternion`, [0], [0, 0, 0, 1]),
  ]));
  const animation = new BearAnimation(model), bear: Bear = createGame(defaultCourse()).bear;
  let time = 0;
  const play = (seconds: number, change: Partial<Bear> = {}, speed = 0) => {
    Object.assign(bear, change);
    for (let t = 0; t < seconds - 1e-9; t += DT) animation.update(bear, speed, DT, (time += DT));
    return Object.fromEntries((Object.keys(LENGTHS) as Clip[]).map((n) => [n, markers[n].position.y])) as Record<Clip, number>;
  };
  const frame = (seconds: number, change: Partial<Bear> = {}, speed = 0, simSeconds = seconds, stride?: number) => {
    Object.assign(bear, change);
    animation.update(bear, speed, seconds, (time += simSeconds), stride);
    return Object.fromEntries((Object.keys(LENGTHS) as Clip[]).map((n) => [n, markers[n].position.y])) as Record<Clip, number>;
  };
  return { play, frame, markers, animation };
}

test('the bear plays the clip that fits its state', () => {
  const { play, markers } = setup();
  expect(play(0.3).idle).toBeCloseTo(1);
  expect(play(0.3, {}, BEAR.walkSpeed).walk).toBeCloseTo(1);
  expect(play(0.3, {}, BEAR.runSpeed).run).toBeCloseTo(1);
  expect(play(0.3, { charge: 0.5 }).crouch).toBeCloseTo(1);
  expect(markers.crouch.position.x).toBeCloseTo(0.5);
  expect(play(0.2, { charge: -1, mode: 'air' }).launch).toBeCloseTo(1);
  expect(play(0.4).airborne).toBeCloseTo(1);
  expect(play(0.2, { catchTime: 0.35 }).catch).toBeCloseTo(1);
  expect(play(0.2, { catchTime: 0, mode: 'ice' }).land).toBeCloseTo(1);
  expect(play(1.2).idle).toBeCloseTo(1);
  expect(play(0.3, { mode: 'swim' }).swim).toBeCloseTo(1);
});

test('running off after a landing cuts the landing short', () => {
  const { play } = setup();
  play(0.5, { mode: 'air' });
  expect(play(0.6, { mode: 'ice' }, BEAR.runSpeed).run).toBeCloseTo(1);
});

test('outgoing landing continues recovering during an early gait transition', () => {
  const { frame, animation } = setup();
  const land = () => animation.snapshot().clips.clips.find(c => c.name === 'land')!;
  frame(0.5, { mode: 'air' });
  frame(0.34, { mode: 'ice' }, BEAR.runSpeed);
  const before = land();
  expect(before.weight).toBeCloseTo(1);
  const mixed = frame(0.04, {}, BEAR.runSpeed);
  expect(mixed.run).toBeCloseTo(1/3);
  expect(mixed.land).toBeCloseTo(2/3);
  expect(land().time).toBeCloseTo(before.time + 0.04, 8);
  const paused = land();
  frame(0.1, {}, BEAR.runSpeed, 0);
  expect(land()).toEqual(paused);
  frame(0.04, {}, BEAR.runSpeed);
  expect(land().time).toBeCloseTo(before.time + 0.08, 8);
  expect(frame(0.04, {}, BEAR.runSpeed).run).toBeCloseTo(1);
});

test('completed climb samples its terminal pose before blending into idle', () => {
  const { frame, animation } = setup();
  const climb = { time: RECOVERY.climbTime - 2*DT, from: { x: 0, z: -1 }, to: { x: 0, z: 0 } };
  frame(0.2, { mode: 'climb', climb });
  const action = () => animation.snapshot().clips.clips.find(c => c.name === 'climb')!;
  expect(action().time).toBeCloseTo(LENGTHS.climb - 2*DT, 8);
  expect(action().weight).toBeCloseTo(1);
  const weights = frame(DT, { mode: 'ice', climb: { ...climb, time: RECOVERY.climbTime } });
  expect(weights.climb).toBeGreaterThan(0);
  expect(weights.idle).toBeGreaterThan(0);
  expect(action().time).toBeCloseTo(LENGTHS.climb - 1e-4, 8);
  frame(DT, {});
  expect(action().time).toBeCloseTo(LENGTHS.climb - 1e-4, 8);
});

test('blends never stretch or shrink the pose: the weights add up to one', () => {
  const { play } = setup();
  for (const [change, speed] of [[{}, 1], [{ charge: 0.1 }, 0], [{ charge: -1, mode: 'air' }, 0], [{ catchTime: 0.3 }, 0], [{ mode: 'swim' }, 0]] as const)
    for (let i = 0; i < 12; i++) expect(Object.values(play(DT, change, speed)).reduce((a, b) => a + b)).toBeCloseTo(1);
});

test('one loop of a gait covers the ground its paws do', () => {
  const { play, markers } = setup();
  play(0.5, {}, BEAR.runSpeed);
  const before = markers.run.position.x;
  play(13 / 24, {}, BEAR.runSpeed);
  const drift = Math.abs(markers.run.position.x - before);
  expect(Math.min(drift, 1 - drift)).toBeLessThan(0.05);
});

test('the paws reach for the ice before touchdown, and the landing carries on where the reach ended', () => {
  const { play, markers, animation } = setup(), flight = 1.2;
  animation.release(flight);
  play(flight - REACH - 0.05, { mode: 'air' });
  // Half of the clip is the way from stretched to gathered.
  expect(markers.airborne.position.x).toBeGreaterThan(0.4);
  expect(markers.airborne.position.x).toBeLessThanOrEqual(0.5);
  expect(animation.reaching).toBe(false);
  play(REACH);
  expect(animation.reaching).toBe(true);
  const last = markers.land.position.x;
  expect(last).toBeGreaterThan(0);
  play(0.05);
  expect(play(DT, { mode: 'ice' }).land).toBeGreaterThan(0.95);
  expect(markers.land.position.x).toBeCloseTo((REACH + DT) / LENGTHS.land, 1);
  expect(markers.land.position.x).toBeGreaterThan(last);
});

test('a jump into the water never reaches for ice', () => {
  const { play, animation } = setup();
  animation.release(Infinity);
  expect(play(2, { mode: 'air' }).land).toBe(0);
  expect(animation.reaching).toBe(false);
});

test('an earlier jump does not make a later fall reach for the ice', () => {
  const { play, animation } = setup();
  animation.release(0.5);
  play(0.5, { mode: 'air' });
  play(1, { mode: 'ice' });
  expect(play(2, { mode: 'air' }).land).toBe(0);
});

test('a climb from further out is drawn as if it began at the edge, without a jump at either end', () => {
  const start = RECOVERY.bodyClearance + RECOVERY.climbInset, play = (path: number) => {
    const course = defaultCourse(), state = createGame(course), { bear } = state, controls = { moveX: 0, moveZ: 0, walk: false, aimYaw: 0, aimPitch: 0.8, charge: false, cancel: false, catch: false, climb: false };
    bear.mode = 'climb';
    bear.climb = { time: 0, from: { x: 0, z: -path }, to: { x: 0, z: 0 } };
    bear.local = { x: 0, z: -path };
    const drawn = [climbLead(bear) - path], leads = [climbLead(bear)];
    while (bear.mode === 'climb') { stepGame(course, state, controls); leads.push(climbLead(bear)); drawn.push(bear.local.z + leads.at(-1)!); }
    return { drawn, leads };
  };
  const near = play(start), far = play(start + 0.5), grip = Math.round(0.3 / DT);
  expect(Math.max(...near.leads)).toBe(0);
  expect(far.leads[0]).toBe(0);
  expect(far.leads.at(-1)).toBe(0);
  for (let i = grip; i < near.drawn.length; i++) expect(far.drawn[i]).toBeCloseTo(near.drawn[i]!, 5);
  for (let i = 1; i < far.drawn.length; i++) expect(Math.abs(far.drawn[i]! - far.drawn[i - 1]!)).toBeLessThan(0.06);
});

test('extra flight pitch stays shallow even for steep or vertical velocities', () => {
  for (const y of [-20, -8, 0, 8, 20]) {
    const p = flightPitch({ x: 0, y, z: 0 }, 1);
    expect(Math.abs(p)).toBeLessThanOrEqual(MAX_FLIGHT_PITCH);
    expect(p * y).toBeLessThanOrEqual(0);
    expect(Math.abs(flightPitch({ x: 0, y, z: 0 }, 0))).toBe(0);
  }
  expect(flightPitch({ x: 3, y: 1, z: 4 }, 1)).toBeCloseTo(flightPitch({ x: 0, y: 1, z: 5 }, 1));
  expect(flightPitch({ x: 0, y: 0, z: 0 }, 1)).toBeCloseTo(0);
});

test('the authored launch controls pitch before the airborne body follows the arc', () => {
  const { play, animation } = setup();
  animation.release(1.2);
  play(0.2, { mode: 'air' });
  expect(animation.flightPitchInfluence).toBe(0);
  play(0.4);
  expect(animation.flightPitchInfluence).toBe(1);
  play(0.5);
  expect(animation.reaching).toBe(true);
  expect(animation.flightPitchInfluence).toBe(0);
  play(DT, { mode: 'ice' });
  expect(animation.flightPitchInfluence).toBe(0);
});

test('visual pitch smoothing is invariant under equal-time frame subdivisions and pause', () => {
  for (const settling of [false, true]) {
    const a = smoothFlightPitch(-0.2, 0.1, 0.1, settling);
    let b = -0.2;
    for (let i = 0; i < 6; i++) b = smoothFlightPitch(b, 0.1, 0.1 / 6, settling);
    expect(a).toBeCloseTo(b, 12);
    expect(smoothFlightPitch(a, 0, 0, settling)).toBeCloseTo(a, 12);
  }
});

test('the first moving pose starts with the requested mix, not a partially initialized fade', () => {
  const { frame } = setup();
  const speed = BEAR.walkSpeed + (BEAR.runSpeed - BEAR.walkSpeed) * 0.25;
  const first = frame(DT, {}, speed);
  expect(first.walk).toBeCloseTo(0.75);
  expect(first.run).toBeCloseTo(0.25);
  expect(first.idle).toBeCloseTo(0);
});

test('sustained slow movement does not attenuate distance-driven gait travel twice', () => {
  for (const fraction of [0.1, 0.25, 0.5, 0.9]) {
    const { frame, markers } = setup(), speed = BEAR.walkSpeed * fraction;
    frame(DT);
    const started = frame(0.12, {}, speed);
    expect(started.walk).toBeCloseTo(1);
    expect(started.idle).toBeCloseTo(0);
    // The marker's linear track represents normalized gait travel. No
    // wrap occurs during this short sample, so the change must match
    // actual ground-distance phase, not phase times a second speed factor.
    const before = markers.walk.position.x;
    const after = frame(0.05, {}, speed);
    expect(after.walk).toBeCloseTo(1);
    expect(markers.walk.position.x - before).toBeCloseTo(strideOver(speed, 0.05), 6);
    const stopping = frame(0.06, {}, 0);
    expect(stopping.walk).toBeCloseTo(0.5);
    expect(stopping.idle).toBeCloseTo(0.5);
    expect(frame(0.06, {}, 0).idle).toBeCloseTo(1);
  }
});

test('crossfading from a mixed gait preserves the proportions of the outgoing pose', () => {
  const { frame } = setup();
  const speed = BEAR.walkSpeed + (BEAR.runSpeed - BEAR.walkSpeed) * 0.25;
  frame(0.12, {}, speed);
  const next = frame(0.03, { charge: 0.5 });
  expect(next.crouch).toBeCloseTo(0.25);
  expect(next.walk).toBeCloseTo(0.5625);
  expect(next.run).toBeCloseTo(0.1875);
  expect(Object.values(next).reduce((a, b) => a + b)).toBeCloseTo(1);
});

test('an interrupted blend is subdivision invariant for each unchanged target', () => {
  const a = setup(), b = setup();
  const speed = (BEAR.walkSpeed + BEAR.runSpeed) / 2;
  for (const x of [a, b]) x.frame(DT, {}, speed);
  a.frame(0.06, { charge: 0.5 });
  for (let i = 0; i < 3; i++) b.frame(0.02, { charge: 0.5 });
  const one = a.frame(0.06, { mode: 'air', charge: -1 });
  let many = b.frame(0.02, { mode: 'air', charge: -1 });
  for (let i = 0; i < 2; i++) many = b.frame(0.02);
  for (const name of Object.keys(LENGTHS) as Clip[]) expect(many[name]).toBeCloseTo(one[name], 6);
  const paused = a.frame(0, { mode: 'swim' });
  for (const name of Object.keys(LENGTHS) as Clip[]) expect(paused[name]).toBeCloseTo(one[name], 6);
  expect(a.frame(0.12).swim).toBeCloseTo(1);
});

test('flight phase follows simulated elapsed time rather than slow rendering', () => {
  const a = setup(), b = setup();
  for (const x of [a, b]) { x.frame(DT); x.animation.release(1.2); }
  a.frame(0.2, { mode: 'air' }, 0, 0.2);
  b.frame(0.25, { mode: 'air' }, 0, 0.2);
  expect(a.markers.launch.position.x).toBeCloseTo(b.markers.launch.position.x, 6);
  a.frame(0.25, {}, 0, 0.25);
  b.frame(0.8, {}, 0, 0.25);
  expect(a.animation.flightPitchInfluence).toBeCloseTo(b.animation.flightPitchInfluence, 6);
  a.frame(0.62, {}, 0, 0.62);
  b.frame(1.3, {}, 0, 0.62);
  expect(a.animation.reaching).toBe(true);
  expect(b.animation.reaching).toBe(true);
  expect(a.markers.land.position.x).toBeCloseTo(b.markers.land.position.x, 6);
  const last = b.markers.land.position.x;
  b.frame(0.25, {}, 0, 0);
  expect(b.markers.land.position.x).toBeCloseTo(last, 6);
});

test('a late-observed catch starts at its authoritative elapsed window and clears outside flight', () => {
  const { frame, markers } = setup();
  frame(DT);
  frame(0.4, { mode: 'air' });
  const remaining = CATCH.window - 0.15;
  expect(frame(0.15, { catchTime: remaining }).catch).toBeCloseTo(1);
  expect(markers.catch.position.x).toBeCloseTo(0.15 / LENGTHS.catch, 6);
  frame(0.2, { mode: 'swim', catchTime: 0 });
  expect(frame(0.12, { mode: 'air' }).catch).toBeCloseTo(0);
});

test('a backward sample does not count the same simulated interval twice', () => {
  const { frame, markers } = setup();
  frame(DT);
  frame(0.2, { mode: 'air' });
  const before = markers.launch.position.x;
  frame(0.05, {}, 0, -0.05);
  frame(0.05, {}, 0, 0.05);
  expect(markers.launch.position.x).toBeCloseTo(before, 6);
});

test('the mouth stays open during the attempt, and shuts on a fish or when the attempt is over', () => {
  const missed = setup(), open = (4 / 24) / LENGTHS.catch;
  missed.play(0.5, { mode: 'air' });
  for (let left = CATCH.window; left > 0.02; left -= DT) missed.play(DT, { catchTime: left });
  expect(missed.markers.catch.position.x).toBeCloseTo(open, 5);
  missed.play(0.1, { catchTime: 0 });
  expect(missed.markers.catch.position.x).toBeGreaterThan(open + 0.1);

  const caught = setup();
  caught.play(0.5, { mode: 'air' });
  for (let i = 0; i < 12; i++) caught.play(DT, { catchTime: CATCH.window - i * DT });
  expect(caught.markers.catch.position.x).toBeCloseTo(open, 5);
  caught.animation.bite();
  for (let i = 12; i < 18; i++) caught.play(DT, { catchTime: CATCH.window - i * DT });
  expect(caught.markers.catch.position.x).toBeGreaterThan(open + 0.1);
});

test('idle breathing and swimming loops hold on repeated or backward clock samples', () => {
  const { frame, markers } = setup();
  frame(1);
  const idle = markers.idle.position.x;
  expect(idle).toBeCloseTo(1 / LENGTHS.idle);
  frame(0.1, {}, 0, -0.1);
  expect(markers.idle.position.x).toBeCloseTo(idle, 6);
  frame(0.1, {}, 0, 0.1);
  expect(markers.idle.position.x).toBeCloseTo(idle, 6);
  frame(0.1);
  expect(markers.idle.position.x).toBeGreaterThan(idle);

  frame(0.2, { mode: 'swim' });
  const swim = markers.swim.position.x;
  expect(markers.swim.position.y).toBeCloseTo(1);
  expect(swim).toBeCloseTo(1.3 / LENGTHS.swim);
  frame(0.1, {}, 0, -0.1);
  expect(markers.swim.position.x).toBeCloseTo(swim, 6);
  frame(0.1, {}, 0, 0.1);
  expect(markers.swim.position.x).toBeCloseTo(swim, 6);
  frame(0.1);
  expect(markers.swim.position.x).toBeCloseTo((1.4 % LENGTHS.swim) / LENGTHS.swim, 6);
});

test('outgoing idle continues breathing during charge blending', () => {
  const { frame, markers } = setup();
  frame(1);
  const weights = frame(0.03, { charge: 0.2 });
  expect(weights.idle).toBeCloseTo(0.75);
  expect(markers.idle.position.x / weights.idle).toBeCloseTo(1.03 / LENGTHS.idle, 6);
});

test('outgoing gait samples the final authoritative stride before a charge', () => {
  const { frame, markers } = setup();
  const speed = BEAR.walkSpeed + (BEAR.runSpeed - BEAR.walkSpeed) * 0.25;
  frame(0.12, {}, speed, 0.12, 0.25);
  const weights = frame(0.03, { charge: 0.2 }, 0, 0.03, 0.35);
  expect(weights.walk).toBeCloseTo(0.5625);
  expect(weights.run).toBeCloseTo(0.1875);
  expect(markers.walk.position.x / weights.walk).toBeCloseTo(0.35, 6);
  expect(markers.run.position.x / weights.run).toBeCloseTo(0.35, 6);
  const paused = frame(0.03, {}, 0, -0.02, 0.1);
  expect(paused.walk).toBeCloseTo(weights.walk, 6);
  expect(markers.walk.position.x / paused.walk).toBeCloseTo(0.35, 6);
  const resumed = frame(0.03, { charge: -1 }, speed, 0.05, 0.4);
  expect(markers.walk.position.x / resumed.walk).toBeCloseTo(0.4, 6);
  expect(markers.run.position.x / resumed.run).toBeCloseTo(0.4, 6);
});

test('blocked movement blends back to idle instead of holding a running pose', () => {
  const { frame, markers } = setup();
  const before = createGame(defaultCourse()).bear;
  const blocked = { ...before, velocity: { x: BEAR.runSpeed, y: 0, z: 0 } };
  const end = 0.45;
  expect(frame(0.12, {}, BEAR.runSpeed, 0.12, end).run).toBeCloseTo(1);
  const speed = groundSpeed(before, blocked);
  expect(speed).toBe(0);
  const blend = frame(0.06, blocked, speed, 0.06, sampleGroundStride(end, speed, 0.5));
  expect(blend.run).toBeCloseTo(0.5);
  expect(blend.idle).toBeCloseTo(0.5);
  expect(markers.run.position.x / blend.run).toBeCloseTo(end);
  expect(frame(0.06, blocked, speed, 0.06, end).idle).toBeCloseTo(1);
});

test('gait clips advance within a fixed simulation tick across a loop boundary', () => {
  const { frame, markers } = setup();
  const speed = BEAR.runSpeed, advance = strideOver(speed, DT), end = 1 + advance / 2;
  for (const [i, alpha] of [0, 0.25, 0.75, 1].entries()) {
    const phase = sampleGroundStride(end, speed, alpha);
    const elapsed = i === 0 ? DT : DT / 4;
    expect(frame(elapsed, {}, speed, elapsed, phase).run).toBeCloseTo(1);
    expect(markers.run.position.x).toBeCloseTo(phase % 1, 6);
  }
});

test('recovery transfers an interrupted airborne blend and continues the same clock', () => {
  const old = setup(), replacement = setup();
  old.frame(0.2, {}, BEAR.runSpeed);
  old.animation.release(1.2);
  old.frame(0.05, { mode: 'air', charge: -1 });
  const snapshot = old.animation.snapshot();
  replacement.animation.restore(snapshot);
  expect(replacement.animation.snapshot()).toEqual(snapshot);
  for (const name of Object.keys(LENGTHS) as Clip[]) {
    expect(replacement.markers[name].position.toArray()).toEqual(old.markers[name].position.toArray());
  }
  // setup() has independent test clocks: advance the new mixer at the exact
  // same absolute simulation time, not the elapsed reconstruction wall time.
  const next = createGame(defaultCourse()).bear;
  next.mode = 'air'; next.charge = -1;
  for (let i = 1; i <= 20; i++) {
    const time = 0.25 + i * DT;
    old.animation.update(next, 0, DT, time);
    replacement.animation.update(next, 0, DT, time);
    expect(replacement.animation.snapshot()).toEqual(old.animation.snapshot());
    expect(replacement.animation.reaching).toBe(old.animation.reaching);
  }
  expect(replacement.animation.reaching).toBe(old.animation.reaching);
});

test('restore rejects an incompatible authored animation inventory', () => {
  const { animation } = setup(), snapshot = animation.snapshot();
  snapshot.clips.clips[0]!.duration += 1;
  expect(() => animation.restore(snapshot)).toThrow('clip mismatch');
});
