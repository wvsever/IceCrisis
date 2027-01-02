/**
 * Review pictures of the built game: the same moments, seeds and cameras for every commit, so that two commits can be laid side by side.
 * The way to a moment is drawn small and only the picture itself at full size; a software adapter would need minutes otherwise.
 *
 * LOOK_BACKEND=webgl2 takes them with the older renderer instead.
 * LOOK_SHOTS=spawn,splash takes only those moments, and drives no further than the last of them.
 *
 *   LOOK_OUT=/tmp/before LOOK_LIGHTS=daylight,overcast LOOK_SCENES=spawn,run LOOK_QUALITY=high \
 *     GPU_CI_BACKEND=webgpu npx playwright test --config playwright.look.config.mjs
 */
import { test, expect, type Page } from '@playwright/test';
import { createGame, idleControls, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import { generateCourse } from '../src/world/generate';
import { buildCourseWitness } from '../src/world/course-witness';
import type { LightName } from '../src/rendering/light-names';
import type { QualityName } from '../src/rendering/quality';
import { fishPose, type Course } from '../src/simulation/course';
import { DT } from '../src/simulation/constants';
import { driveTape, startReplay } from './replay-harness';
import { environment, join, mkdir, writeFile } from './visual-capture-io.mjs';

const { LOOK_OUT = 'test-results/look-pictures', LOOK_LIGHTS = 'daylight', LOOK_SCENES = '', LOOK_QUALITY = 'high', LOOK_SIZE = '1920x1080', LOOK_PORT = '4173', LOOK_SHOTS = '', LOOK_BACKEND = 'webgpu' } = environment;
const [width, height] = LOOK_SIZE.split('x').map(Number) as [number, number];
const SMALL = { width: 160, height: 90 };

interface Shot { name: string; tick: number }
interface Scene { seed: number; shots: Shot[]; tape: Controls[] }

const played = (course: Course, tape: readonly Controls[]) => {
  const state = createGame(course), states: GameState[] = [structuredClone(state)];
  for (const control of tape) { stepGame(course, state, control); states.push(structuredClone(state)); }
  return states;
};
const moment = (states: GameState[], found: (state: GameState, tick: number) => boolean) => {
  const tick = states.findIndex(found);
  if (tick < 0) throw Error('This moment does not happen');
  return tick;
};
const looking = (yaw: number, pitch?: number): Controls => ({ ...idleControls(), aimYaw: yaw, ...(pitch === undefined ? {} : { aimPitch: pitch }) });

const SCENES: Record<string, () => Scene> = {
  /** Standing still: ahead, towards the sun, away from it and along the edge. */
  spawn: () => ({ seed: 20261227, tape: [looking(-1.05), looking(-1.05), looking(1.05), looking(1.05), looking(-1.85), looking(-1.85)],
    shots: [{ name: 'spawn', tick: 0 }, { name: 'sunward', tick: 2 }, { name: 'away', tick: 4 }, { name: 'into-sun', tick: 6 }] }),
  /** Standing still while the nearest fish falls back into the water: its ring, and what the swell does along the ice. */
  fish: () => {
    const seed = 20261227, course = generateCourse(seed), near = course.fish.filter((f) => f.gap === 0), up = (tick: number) => near.some((f) => fishPose(f, tick * DT).y > 0);
    let fall = 1;
    while (!(up(fall - 1) && !up(fall))) if (++fall > 1200) throw Error('No fish falls');
    return { seed, tape: Array.from({ length: fall + 45 }, () => looking(0)), shots: [{ name: 'fish-splash', tick: fall + 8 }, { name: 'fish-ring', tick: fall + 45 }] };
  },
  /** Along the course: running, in the air, just landed, and further on. */
  run: () => {
    const seed = 20261227, course = generateCourse(seed), { controls } = buildCourseWitness(course), states = played(course, controls);
    const jump = moment(states, (s) => s.bear.mode === 'air'), land = moment(states, (s, t) => t > jump && s.bear.mode === 'ice');
    const later = moment(states, (s, t) => t > land + 60 && s.bear.mode === 'air' && s.bear.position.y > 0.9);
    return { seed, tape: controls.slice(0, later), shots: [{ name: 'running', tick: jump - 6 }, { name: 'flight', tick: jump + 14 }, { name: 'landing', tick: land + 7 }, { name: 'settling', tick: land + 20 }, { name: 'second-jump', tick: later }] };
  },
  /** Into the water and out again. */
  water: () => {
    const seed = 2, course = generateCourse(seed), { controls } = buildCourseWitness(course, true), states = played(course, controls);
    const splash = moment(states, (s) => s.bear.mode === 'swim'), climb = moment(states, (s, t) => t > splash && s.bear.mode === 'climb');
    const out = moment(states, (s, t) => t > climb && s.bear.mode === 'ice');
    return { seed, tape: controls.slice(0, out + 12), shots: [{ name: 'splash', tick: splash + 12 }, { name: 'swimming', tick: Math.round((splash + climb) / 2) }, { name: 'climbing', tick: climb + 40 }, { name: 'out', tick: out + 12 }] };
  },
  /** A run that bends sharply to one side: the body bends with it. */
  turn: () => {
    const seed = 12, course = generateCourse(seed), tape: Controls[] = [];
    for (let t = 0; t < 52; t++) { const way = t < 40 ? -0.6 : 1.2; tape.push({ ...looking(-0.6), moveX: Math.sin(way), moveZ: Math.cos(way) }); }
    if (played(course, tape).some((s) => s.bear.mode !== 'ice')) throw Error('The bear leaves the floe');
    return { seed, tape, shots: [{ name: 'turning', tick: 48 }, { name: 'turned', tick: 52 }] };
  },
  /** Once around the fresh snow of the first floe, and a look back at the tracks: walking, then running. */
  tracks: () => {
    const seed = 12, course = generateCourse(seed), tape: Controls[] = [];
    for (let t = 0; t < 230; t++) {
      const round = -0.6 + t * 0.021;
      tape.push({ ...looking(-1.05), moveX: Math.sin(round), moveZ: Math.cos(round), walk: t < 90 });
    }
    const states = played(course, tape);
    if (states.some((s) => s.bear.mode !== 'ice')) throw Error('The bear leaves the floe');
    tape.push(looking(-2.6), looking(-2.6), looking(0.4), looking(0.4));
    return { seed, tape, shots: [{ name: 'walked', tick: 88 }, { name: 'tracks', tick: 230 }, { name: 'tracks-back', tick: 232 }, { name: 'tracks-side', tick: 234 }] };
  },
};

type Driver = Window & { arcticLeap: { graphics(): { backend?: string; gpuFramesCompleted?: number; gpuFailure?: string | null } }; gpu10Frame(delta: number): void };

/** One more picture of the same moment at this size. */
async function draw(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.evaluate(async () => {
    const h = window as unknown as Driver;
    window.dispatchEvent(new Event('resize'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (document.querySelector('#game canvas') && h.arcticLeap.graphics().backend !== 'webgpu') { h.gpu10Frame(0); h.gpu10Frame(0); return; }
    // The first picture may still be of the old size.
    for (let i = 0; i < 2; i++) {
      const before = h.arcticLeap.graphics().gpuFramesCompleted ?? 0;
      h.gpu10Frame(0);
      const end = performance.now() + 120_000;
      while ((h.arcticLeap.graphics().gpuFramesCompleted ?? 0) <= before) {
        if (h.arcticLeap.graphics().gpuFailure || performance.now() > end) throw Error('No picture: ' + JSON.stringify(h.arcticLeap.graphics()));
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
  });
}

test.use({ viewport: SMALL, baseURL: `http://localhost:${LOOK_PORT}` });
for (const light of LOOK_LIGHTS.split(',') as LightName[]) for (const name of LOOK_SCENES ? LOOK_SCENES.split(',') : Object.keys(SCENES)) {
  test(`${light} ${name}`, async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error' || /validation error|shader error/i.test(m.text())) problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(e.message));
    const planned = SCENES[name]!(), shots = LOOK_SHOTS ? planned.shots.filter((s) => LOOK_SHOTS.split(',').includes(s.name)) : planned.shots;
    test.skip(!shots.length, 'None of the asked moments is in this scene');
    const scene = { ...planned, shots, tape: planned.tape.slice(0, Math.max(1, shots.at(-1)!.tick)) };
    const { identity } = await startReplay(page, { seed: scene.seed, quality: LOOK_QUALITY as QualityName, light, expectedBackend: LOOK_BACKEND as 'webgpu' | 'webgl2', backendParameters: { backend: LOOK_BACKEND, camera: 'auto' } });
    await mkdir(LOOK_OUT, { recursive: true });
    await page.evaluate(() => { const sheet = new CSSStyleSheet(); sheet.replaceSync('#stats { visibility: hidden !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; });
    await driveTape(page, identity.course, scene.tape, {
      ticks: scene.shots.map((s) => s.tick),
      async at(tick) {
        await draw(page, { width, height });
        const file = `${light}-${scene.shots.find((s) => s.tick === tick)!.name}-${LOOK_QUALITY}${LOOK_BACKEND === 'webgpu' ? '' : '-' + LOOK_BACKEND}`;
        await writeFile(join(LOOK_OUT, file + '.png'), await page.screenshot({ timeout: 90_000 }));
        await draw(page, SMALL);
      },
    });
    await writeFile(join(LOOK_OUT, `${light}-${name}-${LOOK_QUALITY}.json`), JSON.stringify({ graphics: identity.graphics, scene: scene.shots }, null, 2));
    expect(problems).toEqual([]);
  });
}
