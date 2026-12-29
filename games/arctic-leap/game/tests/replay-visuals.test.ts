import { describe, expect, test } from 'vitest';
import { selectVisualCheckpoints } from '../e2e/replay-visuals';
import { createGame, type GameEvent, type GameState } from '../src/simulation/simulation';
import { makeCourse, makeFloe } from './helpers';

function states(scenario: 'catch' | 'recovery'): GameState[] {
  const initial = createGame(makeCourse([makeFloe(0,0,0), makeFloe(1,0,7)]));
  const at = { x: 0, y: 1, z: 0 };
  const modes: GameState['bear']['mode'][] = scenario === 'catch' ?
    ['ice','ice','air','air','air','ice','ice'] : ['ice','ice','air','air','swim','swim','climb','climb','ice'];
  const events: Record<number, GameEvent> = scenario === 'catch' ?
    { 2: { type: 'launch', position: at }, 3: { type: 'catch', position: at, fish: 0, points: 10 },
      5: { type: 'land', position: at, floe: 1, inset: 1 } } :
    { 2: { type: 'launch', position: at }, 4: { type: 'splash', position: at }, 6: { type: 'climb', position: at } };
  return modes.map((mode, tick) => {
    const state = structuredClone(initial);
    state.tick = tick;
    state.bear.mode = mode;
    state.bear.charge = tick === 1 ? 0.6 : -1;
    const event = events[tick];
    state.events = event ? [event] : [];
    return state;
  });
}
describe('GPU-10 visual checkpoint planning', () => {
  test('uses exact event ticks and merges labels without extra renders', () => {
    const checkpoints = selectVisualCheckpoints(states('catch'), 'catch');
    expect(checkpoints.map(c => c.tick)).toEqual([0,1,2,3,5,6]);
    expect(checkpoints.find(c => c.tick === 3)?.labels).toEqual(['airborne','catch']);
    expect(checkpoints.find(c => c.tick === 3)?.events).toEqual(['catch']);
    expect(selectVisualCheckpoints(states('catch'), 'catch')).toEqual(checkpoints);
  });
  test('covers water entry, swimming, climb entry and completed recovery', () => {
    const checkpoints = selectVisualCheckpoints(states('recovery'), 'recovery');
    expect(checkpoints.flatMap(c => c.labels)).toContain('recovered');
    expect(checkpoints.find(c => c.labels.includes('swimming'))?.tick).toBe(5);
    expect(checkpoints.find(c => c.labels.includes('climbing'))?.tick).toBe(7);
    expect(checkpoints.at(-1)?.mode).toBe('ice');
  });
  test('rejects gaps and missing required events', () => {
    const trace = states('catch');
    trace[3]!.events = [];
    expect(() => selectVisualCheckpoints(trace, 'catch')).toThrow('Missing visual checkpoint: catch');
    expect(() => selectVisualCheckpoints(trace.filter(s => s.tick !== 1), 'catch')).toThrow('Incomplete');
  });
});
