import { describe, expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { Game, REST, type Input, type Save } from '../src/sim/game';
import { LEVEL_1, LEVEL_2, LEVEL_3, Player, shore, station, water, weights } from './walkthrough';

describe.each([[1, LEVEL_1], [2, LEVEL_2], [3, LEVEL_3]] as const)('level %i', (level, parts) => {
  test('can be finished from start to end with the buttons a player has', () => {
    const p = new Player(new Game(null, level));
    for (const part of parts) part(p);
    expect(p.game.ended).toBe(true);
    expect(p.log.filter((e) => e.type === 'death')).toEqual([]);
  });

  test('the same input gives the same run', () => {
    const p = new Player(new Game(null, level));
    parts[0]!(p); parts[1]!(p);
    const again = new Game(null, level);
    for (const i of p.inputs) again.step(i);
    expect(again.pos).toEqual(p.game.pos);
    expect(again.save()).toEqual(p.game.save());
  });

  test('every fish, stone, spawn point and lever is in free space', () => {
    const g = new Game(null, level);
    const { fish, stones, checkpoints, levers } = g.level;
    for (const [name, at] of [...fish.map((f, n) => [`fish ${n}`, f] as const), ...stones.map((s) => [s.id, s.at] as const), ...levers.map((l) => [l.id, l.at] as const), ...checkpoints.map((c) => [c.id, c.spawn] as const)])
      expect(g.free([at[0], at[1] + 0.01, at[2]]), name).toBe(true);
  });
});

describe('level 1', () => {
  test('can be finished with the east heart first', () => {
    const p = new Player(new Game());
    for (const part of [shore, water, weights, station]) part(p);
    expect(p.game.ended).toBe(true);
  });
  test('can be finished after loading a save at each part', () => {
    let game = new Game();
    for (const part of LEVEL_1) {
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
  test('a save from before there were two levels still loads', () => {
    const { level: _level, cub: _cub, ...old } = new Game().save();
    expect(new Game({ ...old, checkpoint: 'hall' }).level.id).toBe(1);
  });
});

describe('level 2', () => {
  const at = (x: number, y: number, z: number, save?: Partial<Save>) => { const g = new Game(save ? { ...new Game(null, 2).save(), ...save } : null, 2); g.pos.splice(0, 3, x, y, z); g.step(REST); return g; };
  test('a save on the ship keeps the level, the breakers and the cub', () => {
    const g = at(0, 9.01, 20, { levers: ['breaker-engine', 'breaker-bridge', 'breaker-mast'], opened: ['cage-cub', 'gate-engine'], cub: true, checkpoint: 'deck' });
    const back = new Game(JSON.parse(JSON.stringify(g.save())));
    expect([back.level.id, back.cub, back.powerOff, back.box('cage-cub').on]).toEqual([2, true, true, false]);
  });
  test('leaving without the cub does not end the level', () => {
    const g = at(0, 0.01, -8);
    for (let n = 0; n < 120; n++) g.step(REST);
    expect(g.ended).toBe(false);
  });
  test('the catwalk is out of reach without a piston', () => {
    const g = at(0, 1.01, 60.5);
    let highest = 0;
    for (let n = 0; n < 900; n++) { g.step({ ...REST, z: 1, jump: n % 60 < 30 }); highest = Math.max(highest, g.pos[1]); }
    expect(highest).toBeLessThan(4);
  });
  test('the wind pushes her on open deck and not behind a container', () => {
    const drift = (x: number, z: number) => { const g = at(x, 9.01, z); const from = g.pos[0]; for (let n = 0; n < 170; n++) g.step(REST); return g.pos[0] - from; };
    expect(drift(-4, 12)).toBeGreaterThan(2);
    expect(Math.abs(drift(-4.4, 18))).toBeLessThan(0.05);
  });
  test('a belt carries her and a piston lifts her', () => {
    const belt = at(0, 1.07, 55); for (let n = 0; n < 60; n++) belt.step(REST); expect(belt.pos[2]).toBeLessThan(53);
    const lift = at(-4.5, 1.6, 59); let highest = 0; for (let n = 0; n < 360; n++) { lift.step(REST); highest = Math.max(highest, lift.pos[1]); expect(lift.mode).not.toBe('dead'); } expect(highest).toBeGreaterThan(4.1);
  });
});

describe('level 3', () => {
  const at = (x: number, y: number, z: number, save?: Partial<Save>) => { const g = new Game(save ? { ...new Game(null, 3).save(), ...save } : null, 3); g.pos.splice(0, 3, x, y, z); g.step(REST); return g; };
  const run = (g: Game, seconds: number, input: Partial<Input>) => { let highest = -99; for (let n = 0; n < seconds * 60; n++) { g.step({ ...REST, ...input }); highest = Math.max(highest, g.pos[1]); } return highest; };
  test('she stands on the land, walks up it, and comes down again', () => {
    const g = at(22, 6.3, 13.5); run(g, 0.5, {}); expect([g.mode, g.footing]).toEqual(['ground', 'land']); expect(g.pos[1]).toBeCloseTo(g.level.land!.at(g.pos[0], g.pos[2]), 2);
    const up = at(45, 8, 23); run(up, 0.5, {}); const low = up.pos[1]; run(up, 3, { x: 1 }); expect(up.pos[1]).toBeGreaterThan(low + 1); expect(up.mode).toBe('ground');
    run(up, 3, { x: -1 }); expect(up.pos[1]).toBeLessThan(low + 0.8);
  });
  test('the tall containers are out of reach without the crate', () => {
    const g = at(-33, 2.86, 18.4); let highest = 0; for (let n = 0; n < 10; n++) highest = Math.max(highest, run(g, 0.5, { z: -1, jump: true }), run(g, 0.5, { z: -1 })); expect(highest).toBeLessThan(6);
  });
  test('the crate stays on the quay and keeps its height in a save', () => {
    const g = at(-23.4, 2.86, 18); g.yaw = -Math.PI / 2; run(g, 0.3, {}); run(g, 0.05, { act: true }); expect(g.mode).toBe('grip'); run(g, 14, { x: -1 });
    const { min, max } = g.box('crate-quay'); expect([min[0], max[0]]).toEqual([-42, -40]); expect(min[1]).toBe(2.85);
    expect(new Game(JSON.parse(JSON.stringify(g.save()))).box('crate-quay').min).toEqual(min);
  });
  test('nobody leaves over the bridge without the cub', () => {
    const g = at(56, 3.6, -101.8); run(g, 1, {}); expect(g.ended).toBe(false);
    const both = at(56, 3.6, -101.8, { levers: ['breaker-boathouse', 'breaker-stack', 'breaker-ship'], opened: ['cage-cub'], cub: true }); run(both, 1, {}); expect(both.ended).toBe(true);
  });
});

describe('the rules', () => {
  const at = (x: number, y: number, z: number, level = 1) => { const g = new Game(null, level); g.pos.splice(0, 3, x, y, z); for (let n = 0; n < 5; n++) g.step(REST); return g; };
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
  test('letting go of a block while it slides is not forgotten', () => {
    const g = at(-23.45, 2.01, 3); g.yaw = -Math.PI / 2;
    g.step({ ...REST, act: true }); expect(g.mode).toBe('grip');
    run(g, 0.5, { x: -1 }); expect(g.shove).not.toBeNull();
    g.step({ ...REST, act: true }); run(g, 1, {});
    expect(g.mode).toBe('ground');
    g.step({ ...REST, act: true }); run(g, 0.2, {}); expect(g.mode).toBe('grip');
  });
  test('drifting ice does not push a swimming bear under', () => {
    for (let start = 0; start < 9; start += 0.5) {
      const g = new Game(); g.time = start; g.step(REST);
      g.pos.splice(0, 3, g.box('floe-2').min[0] - 0.52, -1.4, -37.5); g.mode = 'swim';
      run(g, 3, {});
      expect(g.pos[1], `from ${start} s`).toBeGreaterThan(-1.2);
    }
  });
  test('standing still on a load of the crane she rides along', () => {
    const g = at(0, 16.25, 38, 2); run(g, 11, {}); expect(g.pos[1]).toBeGreaterThan(16);
  });
  test('running into a wall she can climb shows how', () => {
    const g = at(-6, 1.01, -21); run(g, 0.5, { z: 1 }); expect(g.hint()?.id).toBe('ledge');
  });
  test('she shuffles aside to climb past something that stands next to the edge', () => {
    const g = at(-4, 9.01, 38.65, 2); g.time = 4; g.vel[0] = 0; g.pos[0] = -4.1; run(g, 0.4, { z: 1, jump: true }); run(g, 1, { z: 1 });
    expect(g.pos[1]).toBeGreaterThan(11.5);
  });
  test('a roar stuns a drone', () => {
    const g = at(-18, 2.01, 58); g.step({ ...REST, roar: true }); run(g, 4, {});
    expect(g.drones[0]!.stun).toBeGreaterThan(0);
  });
  test('random play never leaves her inside a solid or outside the world', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [level, ...start] of [[1, 0, 0.6, -60], [1, 0, 2.01, 1], [1, -20, 2.01, 6], [1, 49, 2.01, 6], [1, 0, 2.01, 38], [2, 0, 0.01, -54], [2, 16, 0.01, 3], [2, 0, 9.01, 13], [2, -2, 1.01, 24], [2, 0, 1.01, 45.5], [2, 4, 17.01, 62], [3, -34, 0.6, -67], [3, 0, 1.81, -30], [3, 24, 3.81, -23], [3, 22, 6.3, 14], [3, 10, 2.86, 15], [3, -24, 2.76, 35], [3, 56, 4.1, -84]] as const) {
      const g = at(start[0], start[1], start[2], level);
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
  }, 30_000);
  test('the rules use no browser or drawing code', () => {
    for (const f of readdirSync('src/sim')) expect(readFileSync(`src/sim/${f}`, 'utf8')).not.toMatch(/from '(three|\.\.\/)|\b(window|document|performance)\./);
  });
});
