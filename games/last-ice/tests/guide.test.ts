import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { goal, Guide, PATIENCE } from '../src/guide';
import { LEVEL_1, LEVEL_2, LEVEL_3, Player } from './walkthrough';

test.each([[1, LEVEL_1], [2, LEVEL_2], [3, LEVEL_3]] as const)('always names a place in level %i, and the way through the level goes past each of them', (level, parts) => {
  const p = new Player(new Game(null, level)); for (const part of parts) part(p);
  // Some words change at the edge of a zone, before she is there.
  const g = new Game(null, level), missed: string[] = []; let task = g.objective(), nearest = Infinity, first = 0;
  for (const i of p.inputs) {
    g.step(i); if (g.ended) break;
    const now = goal(g); expect(now, `${g.zone}: ${g.objective()}`).not.toBeNull();
    if (g.objective() !== task) { if (nearest > Math.max(9, first / 2)) missed.push(`${task} ${nearest.toFixed(1)}`); task = g.objective(); nearest = Infinity; first = 0; }
    const far = Math.hypot(...now!.map((v, n) => v - g.pos[n]!)); first ||= far; nearest = Math.min(nearest, far);
  }
  expect(g.ended).toBe(true); expect(missed).toEqual([]); expect(goal(g)).toBeNull();
});
test('shows the way after a while, or at once when asked, and points the right way', () => {
  const g = new Game(), guide = new Guide(); g.pos.splice(0, 3, 0, 6.2, -60); expect(guide.show(g, 0)).toBeNull();
  guide.ask(g.time); const ahead = guide.show(g, 0)!; expect(ahead.text).toBe('43 m'); // The cave lies ahead and a little to the left: at yaw 0 the left is +x.
  expect(ahead.turn).toBeLessThan(0); expect(ahead.turn).toBeGreaterThan(-0.3); expect(guide.show(g, Math.PI / 2)!.turn).toBeGreaterThan(1);
  g.time += 20; expect(guide.show(g, 0)).toBeNull(); g.time += PATIENCE; expect(guide.show(g, 0)).not.toBeNull();
  g.zone = 'The Frozen Hall'; expect(guide.show(g, 0)).toBeNull();
});
