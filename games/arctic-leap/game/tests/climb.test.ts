import { Mesh, SkinnedMesh, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, test } from 'vitest';
import { BearAnimation, climbLead } from '../src/rendering/animation';
import { Afloat } from '../src/rendering/bear-afloat';
import { PawLevel } from '../../../../arctic-engine/creatures/paw-level.ts';
import { pawAbove, SnowLevel, snowUnder, weightOnIce } from '../src/rendering/snow-level';
import { BEAR, DT, RECOVERY } from '../src/simulation/constants';
import { floePose, toLocal, toWorld, type Course } from '../src/simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { createGame, idleControls, stepGame, type Bear } from '../src/simulation/simulation';
import { generateCourse } from '../src/world/generate';
import { readShape } from './model-files.mjs';

// The real rules, bear and ice, tick by tick from the water until the bear stands: what a player sees, without a browser.
const PAWS = { FL: 'fingersL', FR: 'fingersR', HL: 'toesL', HR: 'toesR' } as const;
type Paw = keyof typeof PAWS;
/** From the last joint of a paw down to its sole, in metres. */
const SOLE = 0.026;
/** A paw this near the snow, in metres, that hardly moves over it carries weight. */
const DOWN = 0.035, STILL = 0.004;
/** Farther than this in one tick, in metres, the trunk or head seems to jump. */
const MOST_STEP = 0.1;

interface Frame { floe: number; mode: Bear['mode']; time: number; height: number; paws: Record<Paw, { above: number | null; moved: number }>; deepest: number; step: number }

const load = async (id: string) => { const file = await new GLTFLoader().parseAsync(readShape(`${id}.glb`).buffer, ''); file.scene.animations = file.animations; return file.scene as Object3D; };

/** Swims straight at a side of the floe, climbs with the key held and then stands for a second. Draws one picture in every `every` ticks; `restart` puts it back on the middle of the floe, that many seconds into the climb. */
function replay(course: Course, model: Object3D, level: SnowLevel, floe: number, from: number, { every = 1, restart = Infinity } = {}): Frame[] {
  const state = createGame(course), { bear } = state, shape = FLOE_SHAPES[course.floes[floe]!.model], frames: Frame[] = [];
  const start = floePose(course.floes[floe]!, 0), out = toWorld(start, Math.sin(from) * 5, Math.cos(from) * 5), yaw = Math.atan2(start.x - out.x, start.z - out.z);
  Object.assign(bear, { mode: 'swim', position: { x: out.x, y: BEAR.swimHeight, z: out.z }, velocity: { x: 0, y: 0, z: 0 }, yaw });
  const animation = new BearAnimation(model), afloat = new Afloat(), paws = new PawLevel(model), joints: Object3D[] = [], skins: SkinnedMesh[] = [];
  model.traverse((o) => { if ((o as Mesh).isMesh && (o as SkinnedMesh).isSkinnedMesh) skins.push(o as SkinnedMesh); });
  for (const name of ['pelvis', 'chest', 'head', ...Object.values(PAWS)]) joints.push(model.getObjectByName(name)!);
  const last = new Map<Object3D, { x: number; y: number; z: number }>(), p = new Vector3();
  const seconds = DT * every;
  let raised = 0, stood = 0, before = structuredClone(bear);
  for (let tick = 0; tick < 1200 && stood < 60; tick++) {
    const position = bear.position, away = { x: start.x - position.x, z: start.z - position.z }, far = Math.hypot(away.x, away.z);
    const swimming = bear.mode === 'swim';
    // `moveZ` is ahead of where the player looks.
    stepGame(course, state, { ...idleControls(), aimYaw: Math.atan2(away.x, away.z), moveZ: swimming && far > 0.5 ? 1 : 0, climb: swimming && tick > 30 });
    if (state.tick % every) continue;
    const time = state.tick * DT, pose = floePose(course.floes[floe]!, time), at = bear.position, moved = Math.hypot(at.x - before.position.x, at.z - before.position.z);
    if (bear.mode === 'climb' && bear.climb.time > restart) {
      restart = Infinity;
      Object.assign(bear, { mode: 'ice', floe, local: { x: 0, z: 0 }, position: { x: pose.x, y: shape.top, z: pose.z }, velocity: { x: 0, y: 0, z: 0 } });
      before = structuredClone(bear); raised = 0; paws.reset(); afloat.reset(); last.clear();
      continue;
    }
    const place = toLocal(pose, at.x, at.z);
    raised += (weightOnIce(bear) * snowUnder(level, place.x, place.z, bear.yaw - pose.yaw, shape.top) - raised) * (1 - Math.exp(-seconds / 0.07));
    paws.release();
    animation.update(bear, bear.mode === 'ice' ? Math.hypot(bear.velocity.x, bear.velocity.z) : moved / seconds, seconds, time);
    afloat.update(course, bear, at, bear.yaw, time, seconds);
    const ahead = climbLead(bear) - afloat.back;
    model.position.set(at.x + Math.sin(bear.yaw) * ahead, at.y + afloat.height + raised, at.z + Math.cos(bear.yaw) * ahead);
    model.rotation.set(0, bear.yaw, 0);
    paws.apply(bear.mode === 'swim' ? null : (x, z) => { const q = toLocal(pose, x, z); return pawAbove(level, q.x, q.z, shape.top) - raised; }, seconds);
    model.updateMatrixWorld(true);

    const local = (v: Vector3) => ({ ...toLocal(pose, v.x, v.z), y: v.y });
    let step = 0;
    const row = {} as Frame['paws'];
    for (const joint of joints) {
      const now = local(joint.getWorldPosition(p)), was = last.get(joint);
      // The trunk and head; the paws are faster.
      if (was && joints.indexOf(joint) < 3) step = Math.max(step, Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z));
      for (const paw of Object.keys(PAWS) as Paw[]) {
        if (joint.name !== PAWS[paw]) continue;
        const inside = edgeInfo(shape.outline, now.x, now.z).inset > 0, snow = inside && level.at(now.x, now.z) !== null ? shape.top + pawAbove(level, now.x, now.z, shape.top) : null;
        row[paw] = { above: snow === null ? null : now.y - SOLE - snow, moved: was ? Math.hypot(now.x - was.x, now.z - was.z) : Infinity };
      }
      last.set(joint, now);
    }
    // The skin against the ice above the water: how far in, from above or from the side, whichever is less.
    let deepest = 0;
    if (bear.mode !== 'swim' && tick % 3 === 0) for (const skin of skins) {
      const count = skin.geometry.attributes.position!.count;
      for (let i = 0; i < count; i++) {
        const v = local(skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld));
        if (v.y < 0.02) continue;
        const { inset } = edgeInfo(shape.outline, v.x, v.z), snow = inset > 0 ? level.at(v.x, v.z) : null;
        if (snow !== null) deepest = Math.max(deepest, Math.min(snow - v.y, inset));
      }
    }
    frames.push({ floe: bear.floe, mode: bear.mode, time: bear.climb.time, height: local(joints[1]!.getWorldPosition(p)).y, paws: row, deepest, step });
    before = structuredClone(bear);
    if (bear.mode === 'ice') stood += every;
  }
  return frames;
}

const carries = ({ above, moved }: { above: number | null; moved: number }) => above !== null && Math.abs(above) < DOWN && moved < STILL;

describe('from the water onto the ice', () => {
  const course = generateCourse(2), runs: { name: string; frames: Frame[] }[] = [];
  beforeAll(async () => {
    const bear = await load('polar-bear-cub');
    for (const [floe, from] of [[1, 3.5], [2, 3.5], [2, 4.4], [3, 2.6], [3, 3.5]] as const) {
      runs.push({ name: `floe ${floe} from ${from}`, frames: replay(course, bear, new SnowLevel(await load(course.floes[floe]!.model)), floe, from) });
    }
  }, 60_000);

  const each = (check: (climb: Frame[], frames: Frame[]) => void) => { for (const { name, frames } of runs) { try { check(frames.filter((f) => f.mode === 'climb'), frames); } catch (e) { (e as Error).message = `${name}: ${(e as Error).message}`; throw e; } } };
  const first = (climb: Frame[], paw: Paw) => climb.findIndex((f) => carries(f.paws[paw]));

  test('it swims up, climbs the floe it came for and stands, without a jump between or during these', () => {
    each((climb, frames) => {
      expect([...new Set(frames.map((f) => f.mode))]).toEqual(['swim', 'climb', 'ice']);
      expect(climb.length * DT).toBeCloseTo(RECOVERY.climbTime, 1);
      expect(new Set(climb.map((f) => f.floe)).size).toBe(1);
      // The first pictures come out of the resting pose.
      expect(Math.max(...frames.slice(30).map((f) => f.step))).toBeLessThan(MOST_STEP);
    });
  });

  test('first contact is a front paw on the snow, soon', () => {
    each((climb) => {
      const fore = Math.min(first(climb, 'FL'), first(climb, 'FR'));
      expect(fore).toBeGreaterThan(0);
      expect(climb[fore]!.time).toBeLessThan(0.36);
      expect(Math.min(first(climb, 'HL'), first(climb, 'HR'))).toBeGreaterThan(fore);
    });
  });

  test('during the pull-up both front paws hold where they are, and the chest rises on them', () => {
    each((climb) => {
      const start = Math.max(first(climb, 'FL'), first(climb, 'FR')), pull = climb.slice(start, start + 24);
      for (const f of pull) for (const paw of ['FL', 'FR'] as const) expect(carries(f.paws[paw])).toBe(true);
      expect(pull.at(-1)!.height - pull[0]!.height).toBeGreaterThan(0.03);
      for (let i = 1; i < climb.length; i++) if (climb[i]!.time > 0.36) expect(climb[i]!.height).toBeGreaterThan(climb[i - 1]!.height - 0.005);
    });
  });

  test('the weight goes from paw to paw: never without one that carries', () => {
    each((climb) => {
      for (const f of climb.slice(Math.min(first(climb, 'FL'), first(climb, 'FR')))) expect(Object.values(f.paws).some(carries)).toBe(true);
    });
  });

  test('both hind paws come onto the ice before the climb ends, and then all four stand still on the snow', () => {
    each((climb, frames) => {
      for (const paw of ['HL', 'HR'] as const) { expect(first(climb, paw)).toBeGreaterThan(0); expect(climb[first(climb, paw)]!.time).toBeLessThan(RECOVERY.climbTime - 0.1); }
      // A bear that stands shifts its weight now and then and lifts one paw a little.
      for (const f of frames.slice(-50)) {
        const off = Object.values(f.paws).map(({ above }) => Math.abs(above ?? 1)).sort((a, b) => a - b);
        expect(off[2]).toBeLessThan(0.003);
        expect(off[3]).toBeLessThan(0.025);
        expect(Object.values(f.paws).filter(({ moved }) => moved < 0.001).length).toBeGreaterThanOrEqual(3);
      }
    });
  });

  test('it looks the same at a low frame rate', async () => {
    const bear = await load('polar-bear-cub'), level = new SnowLevel(await load(course.floes[2]!.model)), all = runs[1]!.frames.filter((f) => f.mode === 'climb');
    for (const every of [2, 3]) {
      const few = replay(course, bear, level, 2, 3.5, { every }).filter((f) => f.mode === 'climb');
      expect(few.length).toBeGreaterThan(all.length / every - 2);
      for (const f of few) {
        const same = all.find((g) => Math.abs(g.time - f.time) < DT / 2)!;
        expect(Math.abs(f.height - same.height)).toBeLessThan(0.02);
        for (const paw of Object.keys(PAWS) as Paw[]) if (carries(same.paws[paw])) expect(Math.abs(f.paws[paw].above! - same.paws[paw].above!)).toBeLessThan(0.01);
      }
    }
  }, 30_000);

  test('a restart halfway up leaves nothing of the climb behind', async () => {
    const bear = await load('polar-bear-cub'), level = new SnowLevel(await load(course.floes[2]!.model));
    for (const restart of [0.2, 0.8, 1.3]) {
      const after = replay(course, bear, level, 2, 3.5, { restart }).filter((f) => f.mode === 'ice');
      expect(after.length).toBe(60);
      for (const f of after.slice(-20)) expect(Object.values(f.paws).filter(({ above }) => Math.abs(above ?? 1) < 0.003).length).toBeGreaterThanOrEqual(3);
    }
  }, 30_000);

  test('no part of the skin goes far into the ice that one sees', () => {
    // Every point of the skin. The bear before this one reached 0.0569 and this one 0.0566; a look at one point in 17 missed that.
    each((_, frames) => expect(Math.max(...frames.map((f) => f.deepest))).toBeLessThan(0.058));
  });
});
