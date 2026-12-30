import { describe, expect, test } from 'vitest';
import { animationSeed, buildAnimationPlan, MAX_ANIMATION_FRAMES, MAX_ANIMATION_TICKS } from '../e2e/visual-capture-animation-plan';
import { generateCourse } from '../src/world/generate';

describe('VPT-01D movement catalogue', () => {
  test('locomotion has stable unique bounded checkpoint IDs and consecutive transitions', () => {
    const course = generateCourse(animationSeed('locomotion'));
    const a = buildAnimationPlan(course, 'locomotion');
    expect(buildAnimationPlan(course, 'locomotion')).toEqual(a);
    expect(a.cases.length).toBeLessThanOrEqual(MAX_ANIMATION_FRAMES);
    expect(a.tape.length).toBeLessThanOrEqual(MAX_ANIMATION_TICKS);
    expect(new Set(a.cases.map(c => c.tick)).size).toBe(a.cases.length);
    expect(new Set(a.cases.map(c => c.id)).size).toBe(a.cases.length);
    expect(a.groups.flatMap(g => g.frames).every(id => a.cases.some(c => c.id === id))).toBe(true);
    for (const group of a.groups.filter(g => g.id.includes('transition') || g.id === 'turn-weight-transfer')) {
      const ticks = group.frames.map(id => a.cases.find(c => c.id === id)!.tick);
      expect(ticks.every((tick, i) => i === 0 || tick === ticks[i - 1]! + 1)).toBe(true);
    }
    expect(a.checkpoints.every(c => c.mode === 'ice')).toBe(true);
  });
  test('rejects a course with the wrong immutable seed', () => {
    const course = generateCourse(animationSeed('locomotion'));
    expect(() => buildAnimationPlan({ ...course, seed: 2 }, 'locomotion')).toThrow('Unexpected animation course seed');
  });
});
