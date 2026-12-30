import type { Page, TestInfo } from '@playwright/test';
import { writeFile } from './visual-capture-io.mjs';
import type { DebugView } from '../src/game';
import type { Course } from '../src/simulation/course';
import { createGame, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import { cleanScreenshot } from './clean-screenshot';
import { canonicalTape, divergence } from './replay-contract';
import { sha256 } from './runtime-evidence.mjs';

export type VisualScenario = 'catch' | 'recovery';
export interface VisualCheckpoint {
  tick: number;
  labels: string[];
  mode: GameState['bear']['mode'];
  events: string[];
}

/** Select explicit, reproducible simulation checkpoints before the browser replay.
 * Multiple labels at one tick share one screenshot, not extra rendering steps.
 */
export function selectVisualCheckpoints(states: readonly GameState[], scenario: VisualScenario): VisualCheckpoint[] {
  if (!states.length || states.some((s, i) => s.tick !== i)) throw new Error('Incomplete visual checkpoint trace');
  const selected = new Map<number, VisualCheckpoint>();
  const add = (label: string, state: GameState | undefined) => {
    if (!state) throw new Error('Missing visual checkpoint: ' + label);
    const previous = selected.get(state.tick);
    if (previous) previous.labels.push(label);
    else selected.set(state.tick, { tick: state.tick, labels: [label], mode: state.bear.mode, events: state.events.map(e => e.type) });
  };
  const event = (type: string) => states.find(s => s.events.some(e => e.type === type));
  const middle = (mode: GameState['bear']['mode']) => {
    const matches = states.filter(s => s.bear.mode === mode);
    return matches[Math.floor(matches.length / 2)];
  };
  const charge = states.filter(s => s.bear.mode === 'ice' && s.bear.charge > 0)
    .reduce<GameState | undefined>((best, state) => !best || state.bear.charge > best.bear.charge ? state : best, undefined);
  add('spawn', states[0]);
  add('charge', charge);
  add('launch', event('launch'));
  add('airborne', middle('air'));
  if (scenario === 'catch') {
    add('catch', event('catch'));
    add('landing', event('land'));
    add('after-landing', states.at(-1));
  } else {
    add('water-entry', event('splash'));
    add('swimming', middle('swim'));
    add('climb-entry', event('climb'));
    add('climbing', middle('climb'));
    add('recovered', states.at(-1));
  }
  return [...selected.values()].sort((a, b) => a.tick - b.tick);
}

export function planVisualCheckpoints(course: Course, tape: readonly Controls[], scenario: VisualScenario) {
  const oracle = createGame(course), states = [structuredClone(oracle)];
  for (const control of canonicalTape(tape)) {
    stepGame(course, oracle, control);
    states.push(structuredClone(oracle));
  }
  return selectVisualCheckpoints(states, scenario);
}

/** Browser screenshot is captured without advancing the synthetic clock. Hide only
 * the nondeterministic debug timing panel, not the gameplay HUD or scene.
 */
export async function captureVisualCheckpoint(page: Page, info: TestInfo, scenario: VisualScenario, checkpoint: VisualCheckpoint) {
  const snapshot = () => page.evaluate(() => {
    const view = (window as unknown as { arcticLeap: DebugView }).arcticLeap;
    const canvas = document.querySelector<HTMLCanvasElement>('#game canvas')!;
    const drawn = view.drawn();
    return { state: structuredClone(view.state()), aim: view.aim(), graphics: view.graphics(), camera: view.renderedCamera(),
      bearLighting: view.bearLighting(),
      drawn: { quality: drawn.quality, width: canvas.width, height: canvas.height, passes: drawn.passes },
      viewport: { width: innerWidth, height: innerHeight, devicePixelRatio } };
  });
  const before = await snapshot();
  if (before.state.tick !== checkpoint.tick || before.state.bear.mode !== checkpoint.mode ||
      divergence(before.state.events.map(e => e.type), checkpoint.events, 'events', 0) ||
      before.graphics.phase !== 'ready' || before.drawn.passes.main.calls <= 0)
    throw new Error('Visual checkpoint not reached: ' + checkpoint.labels.join(',') + ' at tick ' + checkpoint.tick);
  if (!before.camera?.latest || before.camera.latest.tick !== checkpoint.tick || before.camera.latest.mode !== checkpoint.mode)
    throw new Error('Missing matching rendered camera evidence at tick ' + checkpoint.tick);
  const name = scenario + '-tick-' + String(checkpoint.tick).padStart(5, '0') + '-' + checkpoint.labels.join('-') + '.png';
  const path = info.outputPath(name);
  const bytes = await cleanScreenshot(page, 'css');
  await writeFile(path, bytes);
  const after = await snapshot();
  if (divergence(before, after, 'capture', 0)) throw new Error('Gameplay advanced or changed during capture: ' + name);
  if (bytes.byteLength < 24) throw new Error('Incomplete screenshot: ' + name);
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a)
    throw new Error('Invalid PNG screenshot: ' + name);
  const width = header.getUint32(16), height = header.getUint32(20);
  if (width !== before.viewport.width || height !== before.viewport.height)
    throw new Error('Screenshot dimensions differ from viewport: ' + name);
  await info.attach(name, { path, contentType: 'image/png' });
  return { ...checkpoint, file: name, bytes: bytes.byteLength, sha256: sha256(bytes), width, height,
    aim: before.aim, graphics: before.graphics, drawn: before.drawn, viewport: before.viewport, camera: before.camera, bearLighting: before.bearLighting };
}
