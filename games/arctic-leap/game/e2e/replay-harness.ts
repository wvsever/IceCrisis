import { expect, type Page } from '@playwright/test';
import type { DebugView } from '../src/game';
import { DT } from '../src/simulation/constants';
import type { Course } from '../src/simulation/course';
import type { GraphicsBackend } from '../src/rendering/graphics';
import type { QualityName } from '../src/rendering/quality';
import type { LightName } from '../src/rendering/light-names';
import { createGame, type Controls, type GameState } from '../src/simulation/simulation';
import { advanceReplayOracle, canonicalTape, divergence, requireGameplayBackend, requireReplayCourse } from './replay-contract';
import { courseProfile, generateCourse } from '../src/world/generate';
import { canonicalCourseIdentity, COURSE_IDENTITY_VERSION } from '../src/simulation/course-identity';
import { sha256 } from './runtime-evidence.mjs';
import type { BearLightingFrame } from '../src/rendering/bear-snow-bounce';
import { requireBearLightingFrame } from './bear-lighting-witness';

type Harness = Window & { arcticLeap: DebugView; gpu10Frame: (delta: number) => void; gpu10Context: () => string; gpu10Presentation: () => Promise<void> };
export const tickMs = DT * 1000 + 0.0001; // One tick per frame; accumulated epsilon stays well below one tick.
export const read = (page: Page) => page.evaluate(() => structuredClone((window as unknown as Harness).arcticLeap.state()));

/** Test-only frame scheduler for the ordinary game, installed before Start.
 * Controls still enter via the game's DOM input handlers. No production replay hook or state mutation.
 * Artificial frame time makes these captures unsuitable for performance measurement.
 */
export async function installFrameDriver(page: Page) {
  await page.evaluate(() => {
    let next = 0, now = performance.now();
    const nativeFrame = window.requestAnimationFrame.bind(window);
    // Yield real compositor opportunities without invoking any queued game RAF
    // callbacks or advancing the deterministic simulation clock.
    (window as unknown as Harness).gpu10Presentation = () => new Promise<void>((resolve, reject) => {
      const deadline = window.setTimeout(() => reject(Error('Native compositor frame deadline exceeded')), 10_000);
      nativeFrame(() => nativeFrame(() => { window.clearTimeout(deadline); resolve(); }));
    });
    const pending = new Map<number, FrameRequestCallback>();
    // While the game starts, Three asks for frames itself: with WebGL 2 it looks once a frame whether a graphics card has
    // finished a shader. Those have to come, or the start never ends. The game's own frames begin after `arcticLeap` is there.
    window.requestAnimationFrame = callback => {
      if (!('arcticLeap' in window)) return nativeFrame(callback);
      pending.set(--next, callback); // Below zero, so that no number is also one of the browser's.
      return next;
    };
    const nativeCancel = window.cancelAnimationFrame.bind(window);
    window.cancelAnimationFrame = id => { if (!pending.delete(id)) nativeCancel(id); };
    (window as unknown as Harness).gpu10Frame = delta => {
      now += delta;
      const batch = [...pending];
      for (const [id, callback] of batch) {
        if (pending.delete(id)) callback(now);
      }
    };
  });
}


// Keep the Node-generated expectation separate from browser observations. A worker
// may reuse an immutable course for multiple pages with the same requested seed.
const plannedCourses = new Map<number, Course>();
const expectedByPage = new WeakMap<Page, Course>();
function independentCourse(seed: number): Course {
  let course = plannedCourses.get(seed);
  if (!course) { course = generateCourse(seed); plannedCourses.set(seed, course); }
  return course;
}

export interface ReplayConfiguration {
  seed: number;
  quality: QualityName;
  expectedBackend: GraphicsBackend;
  light?: LightName;
  /** Explicit experimental gameplay selector; never substitute a capability probe. */
  backendParameters?: Record<string, string>;
}

/** Same ordinary built page for every backend; never create a diagnostic canvas
 * in order to satisfy the actual-gameplay backend check.
 */
export async function startReplay(page: Page, config: ReplayConfiguration) {
  const expected = independentCourse(config.seed);
  expectedByPage.delete(page);
  underWay.delete(page);
  const params = new URLSearchParams(config.backendParameters);
  params.set('debug', '');
  params.set('quality', config.quality);
  params.set('light', config.light ?? 'daylight');
  params.set('seed', String(config.seed));
  await page.goto('/?' + params);
  await page.check('#drag');
  const light = await page.locator('#light').inputValue();
  expect(light).toBe(config.light ?? 'daylight');
  await page.evaluate(() => {
    const contexts = new WeakMap<HTMLCanvasElement, string>();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, ...args: [string, ...unknown[]]) {
      const context = Reflect.apply(original, this, args);
      if (context && ['webgpu', 'webgl2', 'webgl', 'experimental-webgl'].includes(args[0])) contexts.set(this, args[0]);
      return context;
    } as typeof original;
    (window as unknown as Harness).gpu10Context = () => {
      const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
      return canvas ? contexts.get(canvas) ?? 'unknown' : 'no-canvas';
    };
  });
  await installFrameDriver(page);
  await page.click('#start');
  await expect(page.locator('#game canvas')).toHaveCount(1, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => 'arcticLeap' in window), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => (window as unknown as Harness).gpu10Frame(0));
  // Reject an actual fallback before waiting for native GPU-only frame counters.
  // The final identity check below still runs after the expected backend is ready.
  const startupBackend = await page.evaluate(() => {
    const h = window as unknown as Harness;
    return { graphics: h.arcticLeap.graphics(), context: h.gpu10Context() };
  });
  requireGameplayBackend(config.expectedBackend, startupBackend.graphics.backend,
    startupBackend.context, startupBackend.graphics.phase);
  // Both backends hand over the picture and hear later that it is finished. A synthetic
  // RAF clock must not issue its next tick until the previous frame completes.
  await page.waitForFunction(() => {
    const graphics = (window as unknown as Harness).arcticLeap.graphics();
    if (graphics.phase !== 'ready' || graphics.gpuFailure)
      throw new Error((graphics.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2') + ' startup frame failed: ' + JSON.stringify(graphics));
    return (graphics.gpuFramesCompleted ?? 0) > 0 && graphics.gpuStage === 'ready';
  }, undefined, { polling: 50, timeout: 60_000 });
  const identity = await page.evaluate(() => {
    const h = window as unknown as Harness, view = h.arcticLeap;
    return { course: view.course, graphics: view.graphics(), aim: view.aim(), canvasContext: h.gpu10Context(),
      viewport: { width: innerWidth, height: innerHeight, devicePixelRatio }, userAgent: navigator.userAgent };
  });
  expect(identity.course.seed).toBe(config.seed);
  requireReplayCourse(identity.course, expected);
  requireGameplayBackend(config.expectedBackend, identity.graphics.backend, identity.canvasContext, identity.graphics.phase);
  const initial = await read(page);
  expect(initial.tick).toBe(0);
  expect(divergence(initial, createGame(expected)), 'independent tick-zero state').toBeNull();
  expectedByPage.set(page, expected);
  const profile = courseProfile(config.seed);
  const courseIdentity = { schema: COURSE_IDENTITY_VERSION, profile,
    plannedSha256: sha256(canonicalCourseIdentity(expected, profile)),
    observedSha256: sha256(canonicalCourseIdentity(identity.course, profile)) };
  return { identity: { ...identity, light, courseIdentity }, initial, expectedCourse: structuredClone(expected) };
}

const underWay = new WeakMap<Page, GameState>();
/** The next `driveTape` goes on with this game instead of starting a new one, and moves `state` along. */
export const continueFrom = (page: Page, state: GameState) => { underWay.set(page, state); };

export async function restartAndExit(page: Page, initial: GameState, checkLightingReset = false) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  const restarted = await read(page);
  expect(restarted).toEqual(initial);
  if (checkLightingReset) expect(await page.evaluate(() => (window as unknown as Harness).arcticLeap.bearLighting())).toBeNull();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(page.locator('#game > *')).toHaveCount(0);
  return restarted;
}

export async function driveTape(page: Page, course: Course, tape: readonly Controls[],
  capture?: { ticks: readonly number[]; at(tick: number): Promise<void>; lighting?: LightName; paceSoftwarePresentation?: boolean }) {
  const canonical = canonicalTape(tape);
  const expected = expectedByPage.get(page) ?? independentCourse(course.seed);
  requireReplayCourse(course, expected);
  const oracle = underWay.get(page) ?? createGame(expected), actualControls: Controls[] = [], trace: GameState[] = [];
  underWay.delete(page);
  expect(divergence(await read(page), oracle), 'independent replay start/continuation state').toBeNull();
  const lightingFrames: BearLightingFrame[] = [];
  if (capture?.lighting) lightingFrames.push(requireBearLightingFrame(await page.evaluate(() => (window as unknown as Harness).arcticLeap.bearLighting()), oracle, course, capture.lighting));
  // The witness supplies world-space swimming directions. Translate them into W plus
  // drag-to-aim DOM input, preserving the fixed tick schedule. Fractional mouse deltas
  // are test-only synthetic inputs; they do not represent physical mouse precision.
  // Reconstruct the DOM-derived aim for comparison; only the planned tape advances the oracle.
  const ticks = [...(capture?.ticks ?? [])];
  if (ticks.some((tick, i) => !Number.isInteger(tick) || tick < 0 || tick > canonical.length || (i > 0 && tick <= ticks[i - 1]!)))
    throw new Error('Invalid checkpoint schedule');
  if (ticks[0] === 0) { await capture!.at(0); ticks.shift(); }
  for (let offset = 0; offset < canonical.length;) {
    // End batches exactly at the next checkpoint so the captured frame cannot be later than its label.
    const end = Math.min(offset + 8, canonical.length, ticks[0] ?? canonical.length);
    const frames = await page.evaluate(async ({ chunk, delta, observeLighting, paceSoftwarePresentation }) => {
      const h = window as unknown as Harness, canvas = document.querySelector<HTMLCanvasElement>('#game canvas')!;
      const key = (code: string, down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
      const wrap = (angle: number) => angle - 2 * Math.PI * Math.floor((angle + Math.PI) / (2 * Math.PI));
      const frames: { input: Controls; state: GameState; lighting: BearLightingFrame | null }[] = [];
      const native = h.arcticLeap.graphics().backend === 'webgpu';
      for (const control of chunk) {
        const moving = Math.hypot(control.moveX, control.moveZ) > 0;
        const yaw = moving ? Math.atan2(control.moveX, control.moveZ) : control.aimYaw;
        const previous = h.arcticLeap.aim();
        const dx = -wrap(yaw - previous.yaw) / 0.0024, dy = -(control.aimPitch - previous.pitch) / 0.0024;
        if (dx !== 0 || dy !== 0) {
          canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2, buttons: 2 }));
          const drag = new MouseEvent('mousemove', { buttons: 2 });
          Object.defineProperties(drag, { movementX: { value: dx }, movementY: { value: dy } });
          window.dispatchEvent(drag);
          window.dispatchEvent(new MouseEvent('mouseup', { button: 2, buttons: 0 }));
        }
        key('KeyW', moving);
        key('Space', control.charge);
        key('KeyE', control.climb);
        key('ShiftLeft', control.walk);
        if (control.cancel) { key('KeyQ', true); key('KeyQ', false); }
        if (control.catch) {
          canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, buttons: 1 }));
          window.dispatchEvent(new MouseEvent('mouseup', { button: 0, buttons: 0 }));
        }
        const aim = h.arcticLeap.aim();
        const input: Controls = { ...control, aimYaw: aim.yaw, aimPitch: aim.pitch,
          moveX: moving ? Math.sin(aim.yaw) : 0, moveZ: moving ? Math.cos(aim.yaw) : 0 };
        const previousFrame = h.arcticLeap.graphics().gpuFramesCompleted ?? 0;
        h.gpu10Frame(delta);
        {
          const deadline = performance.now() + 30_000;
          for (;;) {
            const graphics = h.arcticLeap.graphics();
            if (graphics.phase !== 'ready' || graphics.gpuFailure)
              throw new Error(graphics.backend + ' replay frame failed: ' + JSON.stringify(graphics));
            if ((graphics.gpuFramesCompleted ?? 0) === previousFrame + 1 && graphics.gpuStage === 'ready') break;
            if (performance.now() > deadline) throw new Error(graphics.backend + ' replay submission timed out at tick ' + h.arcticLeap.state().tick);
            // Real browser timers, not simulated RAF time.
            await new Promise<void>(resolve => setTimeout(resolve, 10));
          }
        }
        // Software capture must not flood the compositor with synthetic frames.
        // Drain the submitted WebGL work and let the native compositor present;
        // the game callbacks remain queued in the synthetic scheduler.
        if (!native && paceSoftwarePresentation) {
          const gl = canvas.getContext('webgl2');
          if (!gl || gl.isContextLost()) throw Error('Software replay context unavailable');
          gl.finish();
          await h.gpu10Presentation();
          if (gl.isContextLost()) throw Error('Software replay context lost during presentation');
        }
        frames.push({ input, state: structuredClone(h.arcticLeap.state()), lighting: observeLighting ? h.arcticLeap.bearLighting() : null });
      }
      return frames;
    }, { chunk: canonical.slice(offset, end), delta: tickMs, observeLighting: !!capture?.lighting, paceSoftwarePresentation: !!capture?.paceSoftwarePresentation });
    for (const frame of frames) {
      const planned = canonical[actualControls.length]!;
      advanceReplayOracle(expected, oracle, planned, frame.input, frame.state);
      actualControls.push(frame.input);
      trace.push(frame.state);
      if (capture?.lighting) lightingFrames.push(requireBearLightingFrame(frame.lighting, frame.state, course, capture.lighting, lightingFrames.at(-1)));
    }
    offset = end;
    if (ticks[0] === offset) { await capture!.at(offset); ticks.shift(); }
  }
  expect(ticks).toEqual([]);

  return { actualControls, trace, lightingFrames };
}

