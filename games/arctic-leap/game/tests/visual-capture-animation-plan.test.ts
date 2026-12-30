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
  test.each(['catch', 'recovery'] as const)('validates the full %s capture schedule against actual simulation events', scenario => {
    const plan = buildAnimationPlan(generateCourse(animationSeed(scenario)), scenario);
    expect(plan.cases.length).toBeLessThanOrEqual(MAX_ANIMATION_FRAMES);
    expect(plan.tape.length).toBeLessThanOrEqual(MAX_ANIMATION_TICKS);
    expect(plan.cases.at(-1)!.tick).toBe(plan.tape.length);
    expect(new Set(plan.cases.map(c => c.id)).size).toBe(plan.cases.length);
    expect(plan.groups.flatMap(g => g.frames).every(id => plan.cases.some(c => c.id === id))).toBe(true);
    const events = plan.checkpoints.flatMap(c => c.events);
    expect(events).toContain('launch');
    if (scenario === 'catch') {
      expect(events).toContain('catch');
      expect(events).toContain('land');
      expect(plan.checkpoints.at(-1)!.scoreFish).toBe(1);
    } else {
      expect(events).toContain('splash');
      expect(events).toContain('climb');
      expect(events).not.toContain('catch');
      expect(plan.checkpoints.every(c => c.scoreFish === 0)).toBe(true);
      const miss = plan.groups.find(g => g.id === 'missed-fish-catching')!;
      expect(plan.checkpoints.some(c => miss.frames.includes(c.id) && c.catchCooldown > 0)).toBe(true);
      const recovery = plan.groups.find(g => g.id === 'wet-fur-recovery-shake-window')!;
      expect(recovery.frames.every(id => plan.checkpoints.find(c => c.id === id)!.mode === 'ice')).toBe(true);
    }
  }, 120_000);

  test('rejects a course with the wrong immutable seed', () => {
    const course = generateCourse(animationSeed('locomotion'));
    expect(() => buildAnimationPlan({ ...course, seed: 2 }, 'locomotion')).toThrow('Unexpected animation course seed');
  });
});
