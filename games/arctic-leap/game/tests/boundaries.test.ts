import { expect, test } from 'vitest';

const sources = import.meta.glob('../src/{simulation,world,session}/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

test('simulation, world and session code uses no rendering or browser code', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(5);
  for (const [file, code] of Object.entries(sources)) {
    for (const [, target] of code.matchAll(/from '([^']+)'/g)) expect(target, file).toMatch(/^\.\.?\/(\w+|(simulation|world|session)\/\w+)$/);
    expect(code, file).not.toMatch(/\b((window|document|performance)\.|requestAnimationFrame|new Date|Date\.|Math\.random)/);
  }
});
