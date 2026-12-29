import { afterEach, expect, test, vi } from 'vitest';
import { SoundMaker } from '../src/audio/maker';
import { make } from '../src/audio/synth-worker';

afterEach(() => { vi.unstubAllGlobals(); });

/** Stands in for a worker of the browser. */
class FakeWorker extends EventTarget {
  static last: FakeWorker;
  asked: string[] = [];
  stopped = false;
  constructor() { super(); FakeWorker.last = this; }
  postMessage(name: string) { this.asked.push(name); }
  terminate() { this.stopped = true; }
}

test('without workers the page makes the same sound', async () => {
  vi.stubGlobal('Worker', undefined);
  expect(await new SoundMaker().make('jump')).toEqual(make('jump'));
});

test('takes each sound from the worker, in any order', async () => {
  vi.stubGlobal('Worker', FakeWorker);
  const maker = new SoundMaker(), jump = maker.make('jump'), land = maker.make('land'), a = { channels: [], loudness: 1 }, b = { channels: [], loudness: 2 };
  expect(FakeWorker.last.asked).toEqual(['jump', 'land']);
  FakeWorker.last.dispatchEvent(new MessageEvent('message', { data: { name: 'land', made: b } }));
  FakeWorker.last.dispatchEvent(new MessageEvent('message', { data: { name: 'jump', made: a } }));
  expect(await jump).toBe(a);
  expect(await land).toBe(b);
  maker.dispose();
  expect(FakeWorker.last.stopped).toBe(true);
});

test('a worker that fails leaves no sound waiting', async () => {
  vi.stubGlobal('Worker', FakeWorker);
  const maker = new SoundMaker(), jump = maker.make('jump');
  FakeWorker.last.dispatchEvent(new Event('error', { cancelable: true }));
  expect(await jump).toEqual(make('jump'));
  expect(await maker.make('land')).toEqual(make('land'));
});
