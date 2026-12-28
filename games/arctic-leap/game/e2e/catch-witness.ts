import { CATCH, DT, JUMP } from '../src/simulation/constants';
import { fishPose, floePose, toLocal, type Course } from '../src/simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { createGame, idleControls, mouthOf, previewJump, stepGame, sweptDistance, type Controls } from '../src/simulation/simulation';

/** Test-only deterministic bounded search. All candidates start at the genuine spawn,
 * and only stepGame advances state. A failed search is a hard test failure.
 */
export function buildCatchWitness(course: Course): Controls[] {
  const first = course.floes[0]!, next = course.floes[1]!;
  const fish = course.fish.filter(f => f.gap === 0);
  if (!fish.length) throw new Error('First gap has no fish');
  const start = createGame(course), approach: Controls[] = [];
  const edge = () => {
    const p = toLocal(floePose(first, start.tick * DT), start.bear.position.x, start.bear.position.z);
    return edgeInfo(FLOE_SHAPES[first.model].outline, p.x, p.z).inset;
  };
  // Follow the same strategy as a player: run toward the next floe, stop inside the edge.
  for (let i = 0; i < 300 && edge() > 0.16; i++) {
    const goal = floePose(next, start.tick * DT);
    const yaw = Math.atan2(goal.x - start.bear.position.x, goal.z - start.bear.position.z);
    const control = { ...idleControls(), aimYaw: yaw, moveX: Math.sin(yaw), moveZ: Math.cos(yaw) };
    approach.push(control);
    stepGame(course, start, control);
  }
  if (edge() > 0.16 || edge() < 0 || start.bear.mode !== 'ice') throw new Error('Cannot reach a safe launch edge');
  const waits: Controls[] = [], waiting = structuredClone(start);
  const maxHold = Math.ceil(JUMP.chargeTime / DT);
  const maxWait = Math.ceil(2 * Math.max(...fish.map(f => f.period)) / DT);
  // Search waiting phases, charge durations, headings and elevations. First test landing
  // eligibility, then find a conservative swept mouth/fish intersection in the actual flight.
  for (let wait = 0; wait <= maxWait; wait++) {
    if (wait % 6 === 0) {
      const charged = structuredClone(waiting), chargeTape: Controls[] = [];
      for (let hold = 1; hold <= maxHold; hold++) {
        const charging = { ...idleControls(), charge: true };
        chargeTape.push(charging);
        stepGame(course, charged, charging);
        if (hold % 3 !== 0 && hold !== maxHold) continue;
        const goal = floePose(next, charged.tick * DT + 0.8);
        const heading = Math.atan2(goal.x - charged.bear.position.x, goal.z - charged.bear.position.z);
        for (const pitch of [JUMP.minAngle, Math.PI / 6, Math.PI / 5, JUMP.defaultAngle]) {
          for (const offset of [0, -0.12, 0.12, -0.24, 0.24, -0.36, 0.36]) {
            const yaw = heading + offset, aim = { ...idleControls(), aimYaw: yaw, aimPitch: pitch };
            const prediction = previewJump(course, charged, yaw, pitch);
            if (prediction?.floe !== 1 || prediction.verdict !== 'safe') continue;
            const flight = structuredClone(charged), flightTape: Controls[] = [];
            let snap = false;
            for (let i = 0; i < 180; i++) {
              const before = structuredClone(flight);
              // After a successful catch keep sending catch requests. They must not
              // score the same gap twice (including its alternate fish).
              const control = { ...aim, catch: snap };
              stepGame(course, flight, control);
              if (!snap && i > 0 && flight.bear.mode === 'air') {
                const from = mouthOf(before.bear.position, before.bear.yaw);
                const to = mouthOf(flight.bear.position, flight.bear.yaw);
                const eligible = fish.some(f => {
                  const a = fishPose(f, before.tick * DT), b = fishPose(f, flight.tick * DT);
                  return a.phase === 'leap' && b.phase === 'leap' && b.y > 0.02
                    && sweptDistance(from, to, a, b) < CATCH.reach * 0.9;
                });
                if (eligible) {
                  // Recompute this tick with the real catch input. No guessed score or event.
                  Object.assign(flight, before);
                  control.catch = true;
                  stepGame(course, flight, control);
                  snap = flight.score.fish === 1;
                }
              }
              flightTape.push(control);
              if (flight.bear.mode !== 'air') break;
            }
            if (flight.bear.mode === 'ice' && flight.bear.floe === 1 && flight.score.fish === 1 && snap) {
              // Exercise additional clicks after landing without starting a second jump.
              return [...approach, ...waits, ...chargeTape, ...flightTape,
                ...Array.from({ length: 12 }, () => ({ ...aim, catch: true }))];
            }
          }
        }
      }
    }
    const idle = idleControls();
    waits.push(idle);
    stepGame(course, waiting, idle);
  }
  throw new Error('No safe successful first-gap catch in bounded deterministic search');
}
