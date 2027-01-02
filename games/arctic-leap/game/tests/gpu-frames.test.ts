import { expect, test } from 'vitest';
import { GpuFrames, MAX_GPU_FRAMES_IN_FLIGHT } from '../src/rendering/gpu-frames';

const settle = () => new Promise((done) => setTimeout(done));

function setup() {
  const failures: string[] = [], finish: (() => void)[] = [], errors: ({ message: string } | null)[] = [];
  const state = { live: true, open: 0, deepest: 0 };
  const device = {
    pushErrorScope() { state.deepest = Math.max(state.deepest, ++state.open); },
    async popErrorScope() { state.open--; return (errors.shift() ?? null) as GPUError | null; },
  };
  const frames = new GpuFrames(device, () => state.live, (message) => failures.push(message));
  const draw = () => frames.draw(() => new Promise<void>((done) => finish.push(done)));
  return { frames, draw, finish, failures, errors, state };
}

test('the first picture is drawn alone, later ones up to three at a time', async () => {
  const { frames, draw, finish, state } = setup();
  expect(frames.busy).toBe(false);
  draw();
  expect(frames.busy).toBe(true);
  finish.shift()!();
  await settle();
  expect([frames.completed, frames.busy]).toEqual([1, false]);
  for (let i = 0; i < MAX_GPU_FRAMES_IN_FLIGHT; i++) { expect(frames.busy).toBe(false); draw(); }
  expect(frames.busy).toBe(true);
  expect(frames.completed).toBe(1);
  finish.shift()!();
  await settle();
  expect([frames.completed, frames.busy]).toEqual([2, false]);
  // Error scopes of two pictures never overlap.
  expect(state.deepest).toBe(1);
});

test('a rejected picture is reported and not counted', async () => {
  const { frames, draw, finish, failures, errors } = setup();
  errors.push({ message: 'bad bind group' });
  draw();
  finish.shift()!();
  await settle();
  expect(failures).toEqual(['Error: WebGPU validation: bad bind group']);
  expect([frames.completed, frames.busy]).toEqual([0, false]);
});

test('a picture that throws is reported, closes its scope and leaves room', async () => {
  const { frames, failures, state } = setup();
  frames.draw(() => { throw Error('lost'); });
  await settle();
  expect(failures).toEqual(['Error: lost']);
  expect([frames.completed, frames.busy, state.open]).toEqual([0, false, 0]);
});

test('a picture that finishes after the game has stopped does not count', async () => {
  const { frames, draw, finish, state } = setup();
  draw();
  state.live = false;
  finish.shift()!();
  await settle();
  expect(frames.completed).toBe(0);
});

test('retired frames neither report late failure nor accept new work', async () => {
  const { frames, failures, state } = setup();
  let reject!: (reason: Error) => void;
  frames.draw(() => new Promise<void>((_, fail) => { reject = fail; }));
  frames.retire();
  // A replacement session may already be live; retirement is terminal.
  state.live = true;
  reject(Error('obsolete device'));
  await settle();
  let called = false;
  expect(frames.draw(() => { called = true; })).toBe(false);
  expect(called).toBe(false);
  expect(frames.diagnostics()).toEqual({ pending: 0, completed: 0, submitted: 1,
    rejected: 1, peakPending: 1, failed: 1 });
  expect(failures).toEqual([]);
  expect([frames.completed, frames.busy, state.open]).toEqual([0, false, 0]);
});

test('loss suppresses late validation errors and fences subsequent submissions', async () => {
  const { frames, draw, finish, failures, errors, state } = setup();
  errors.push({ message: 'lost device validation' });
  draw();
  state.live = false;
  finish.shift()!();
  await settle();
  state.live = true;
  draw();
  expect(finish).toHaveLength(0);
  expect(failures).toEqual([]);
  expect(frames.completed).toBe(0);
});

test('capacity is enforced even if a caller forgets to check busy', async () => {
  const { frames, draw, finish } = setup();
  draw();
  draw();
  expect(finish).toHaveLength(1);
  finish.shift()!();
  await settle();
  for (let i = 0; i < 5; i++) draw();
  expect(finish).toHaveLength(3);
  finish.splice(0).forEach(done => done());
  await settle();
  expect(frames.completed).toBe(4);
});

test('a later scope rejection is observed while its frame is still pending', async () => {
  const failures: string[] = [];
  let rejectScope = false;
  const device = {
    pushErrorScope() {},
    popErrorScope() {
      return rejectScope ? Promise.reject(Error('scope rejected')) : Promise.resolve(null);
    },
  };
  const frames = new GpuFrames(device, () => true, message => failures.push(message));
  frames.draw(() => {});
  await settle();
  expect(frames.completed).toBe(1);
  rejectScope = true;
  let finish!: () => void;
  frames.draw(() => new Promise<void>(resolve => { finish = resolve; }));
  await settle();
  finish();
  await settle();
  expect(failures).toEqual(['Error: scope rejected']);
  expect(frames.completed).toBe(1);
});

test('admission is enforced even when callers ignore busy', async () => {
  const { frames, draw, finish, state } = setup();
  expect(draw()).toBe(true);
  expect(draw()).toBe(false);
  expect(finish).toHaveLength(1);
  finish.shift()!();
  await settle();
  for (let i = 0; i < MAX_GPU_FRAMES_IN_FLIGHT; i++) expect(draw()).toBe(true);
  for (let i = 0; i < 10; i++) expect(draw()).toBe(false);
  expect(finish).toHaveLength(MAX_GPU_FRAMES_IN_FLIGHT);
  expect(frames.diagnostics()).toEqual({ pending: 3, completed: 1, submitted: 4,
    rejected: 11, peakPending: 3, failed: 0 });
  for (const complete of finish) complete();
  await settle();
  expect(frames.diagnostics().pending).toBe(0);
  expect(frames.completed).toBe(4);
  expect(state.deepest).toBe(1);
});

test('stopped sessions neither admit work nor report late failures', async () => {
  const { frames, state, failures } = setup();
  let reject!: (error: Error) => void;
  expect(frames.draw(() => new Promise<void>((_, fail) => { reject = fail; }))).toBe(true);
  state.live = false;
  expect(frames.draw(() => { throw Error('must not render'); })).toBe(false);
  reject(Error('obsolete session'));
  await settle();
  expect(failures).toEqual([]);
  expect(frames.diagnostics()).toEqual({ pending: 0, completed: 0, submitted: 1,
    rejected: 1, peakPending: 1, failed: 1 });
  expect(state.open).toBe(0);
});
