import { describe, expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { Game, REST, type Input } from '../src/sim/game';
import { everything, Player, shore, station, water, weights } from './walkthrough';

describe('the level', () => {
  test('can be finished from start to end with the buttons a player has', () => {
    const p = new Player(new Game());
    everything(p);
    expect(p.game.ended).toBe(true);
    expect(p.game.placed).toHaveLength(3);
    expect(p.log.filter((e) => e.type === 'death')).toEqual([]);
  });

  test('can be finished with the east heart first', () => {
    const p = new Player(new Game());
    for (const part of [shore, water, weights, station]) part(p);
    expect(p.game.ended).toBe(true);
  });

  test('the same input gives the same run', () => {
    const p = new Player(new Game());
    shore(p); weights(p);
    const again = new Game();
    for (const i of p.inputs) again.step(i);
    expect(again.pos).toEqual(p.game.pos);
    expect(again.save()).toEqual(p.game.save());
  });

  test('can be finished after loading a save at each part', () => {
    let game = new Game();
    for (const part of [shore, weights, water, station]) {
      const p = new Player(game);
      if (part === weights || part === water) p.go(0, 0.5);
      part(p);
      if (part !== station) {
        const saved = JSON.parse(JSON.stringify(game.save()));
        game = new Game(saved);
        expect(game.save()).toEqual(saved);
      }
    }
    expect(game.ended).toBe(true);
  });

  test('every fish, stone, spawn point and lever is in free space', () => {
    const g = new Game();
    const { fish, stones, checkpoints, levers } = g.level;
    for (const [name, at] of [...fish.map((f, n) => [`fish ${n}`, f] as const), ...stones.map((s) => [s.id, s.at] as const), ...levers.map((l) => [l.id, l.at] as const), ...checkpoints.map((c) => [c.id, c.spawn] as const)])
      expect(g.free([at[0], at[1] + 0.01, at[2]]), name).toBe(true);
  });
});

describe('the rules', () => {
  const at = (x: number, y: number, z: number) => { const g = new Game(); g.pos.splice(0, 3, x, y, z); for (let n = 0; n < 5; n++) g.step(REST); return g; };
  const run = (g: Game, seconds: number, input: Partial<Input>) => { for (let n = 0; n < seconds * 60 && g.mode !== 'dead'; n++) g.step({ ...REST, ...input }); };

  test('the high ledge is out of reach without a block', () => {
    const g = at(-31, 2.01, 12);
    let highest = 0;
    for (let n = 0; n < 600; n++) { g.step({ ...REST, x: -1, jump: n % 60 < 30 }); highest = Math.max(highest, g.pos[1]); }
    expect(highest).toBeLessThan(5);
  });
  test('gates stay shut until they are opened', () => {
    const g = at(0, 2.01, 20);
    run(g, 3, { z: 1 });
    expect(g.pos[2]).toBeLessThan(22.4);
  });
  test('an open vent, a drone and running out of air send her back to the checkpoint', () => {
    const steam = at(16, 7.41, 53); run(steam, 5, {}); expect(steam.mode).toBe('dead');
    const seen = at(-18, 2.01, 58); run(seen, 12, {}); expect(seen.mode).toBe('dead');
    const deep = at(22, -4, 6); run(deep, 40, { act: true }); expect(deep.mode).toBe('dead');
    for (let n = 0; n < 90; n++) deep.step(REST);
    expect(deep.mode).toBe('ground');
  });
  test('a roar stuns a drone', () => {
    const g = at(-18, 2.01, 58); g.step({ ...REST, roar: true }); run(g, 4, {});
    expect(g.drones[0]!.stun).toBeGreaterThan(0);
  });
  test('random play never leaves her inside a solid or outside the world', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const start of [[0, 0.6, -60], [0, 2.01, 1], [-20, 2.01, 6], [49, 2.01, 6], [0, 2.01, 38]] as const) {
      const g = at(start[0], start[1], start[2]);
      let input: Input = REST;
      for (let n = 0; n < 60 * 90; n++) {
        if (n % 20 === 0) { const a = random() * 7; input = { x: Math.sin(a), z: Math.cos(a), jump: random() < 0.4, act: random() < 0.2, roar: random() < 0.05 }; }
        g.step(input);
        g.events.length = 0;
        expect(g.pos.every(Number.isFinite)).toBe(true);
        expect(g.pos[1]).toBeGreaterThan(-13);
        if (g.mode === 'ground' && !g.free([g.pos[0], g.pos[1] + 0.03, g.pos[2]], 1.1)) throw new Error(`inside a solid at ${g.pos} after ${n}`);
      }
    }
  });
  test('the rules use no browser or drawing code', () => {
    for (const f of readdirSync('src/sim')) expect(readFileSync(`src/sim/${f}`, 'utf8')).not.toMatch(/from '(three|\.\.\/)|\b(window|document|performance)\./);
  });
});
