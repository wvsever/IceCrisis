import { afterEach, describe, expect, test, vi } from 'vitest';
import { Mute, normalizeVolume } from '../src/audio/mute';
import { Mixer, type Clips } from '../src/audio/sound';

afterEach(() => vi.unstubAllGlobals());

describe('master volume preferences', () => {
  test('bounds invalid and out-of-range values', () => {
    expect([NaN, Infinity, -Infinity, -1, 0, 0.4, 1, 2].map(normalizeVolume))
      .toEqual([1, 1, 1, 0, 0, 0.4, 1, 1]);
  });

  test('volume and mute persist independently, and listeners can unsubscribe', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    });
    const settings = new Mute(), listener = vi.fn(), stop = settings.onChange(listener);
    settings.setVolume(0.35);
    settings.toggle();
    expect(listener.mock.calls).toEqual([[false, 0.35], [true, 0.35]]);
    const restored = new Mute();
    expect(restored.volume).toBe(0.35);
    expect(restored.muted).toBe(true);
    stop();
    settings.toggle();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('denied browser storage still allows preferences for the current visit', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw Error('denied'); },
      setItem: () => { throw Error('denied'); },
    });
    const settings = new Mute();
    settings.setVolume(0);
    settings.toggle();
    expect(settings.volume).toBe(0);
    expect(settings.muted).toBe(true);
  });
});

test('mixer applies volume at the master output, with mute taking precedence', () => {
  const gains: { value: number; cancelScheduledValues: ReturnType<typeof vi.fn>; setTargetAtTime: ReturnType<typeof vi.fn> }[] = [];
  const context = {
    currentTime: 3,
    destination: {},
    createGain() {
      const gain = { value: 0, cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() };
      gains.push(gain);
      return { gain, connect: vi.fn() };
    },
    createWaveShaper() { return { curve: null, connect: vi.fn() }; },
  } as unknown as BaseAudioContext;
  const mixer = new Mixer(context, {} as Clips, false, 0.35);
  const master = gains[0]!;
  expect(master.value).toBe(0.35);
  mixer.mute(true, 0.6);
  expect(master.setTargetAtTime).toHaveBeenLastCalledWith(0, 3, 0.02);
  mixer.mute(false, 0.6);
  expect(master.setTargetAtTime).toHaveBeenLastCalledWith(0.6, 3, 0.02);
  mixer.mute(false, 0);
  expect(master.setTargetAtTime).toHaveBeenLastCalledWith(0, 3, 0.02);
});
