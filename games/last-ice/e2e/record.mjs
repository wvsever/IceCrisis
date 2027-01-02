// Runs the walkthrough of the unit tests in Node and returns its key presses, with the moments worth a picture.
import { createServer } from 'vite';

export async function recording(level = 1) {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false, hmr: false }, appType: 'custom', logLevel: 'error' });
  const { Player, LEVEL_1, LEVEL_2, LEVEL_3 } = await vite.ssrLoadModule('/tests/walkthrough.ts');
  const { Game } = await vite.ssrLoadModule('/src/sim/game.ts');
  const p = new Player(new Game(null, level)), marks = [], seen = new Set();
  const tick = p.tick.bind(p);
  const spots = level === 3 ? [
    ['ice', (g) => g.time > 1, 0.7, 0.12], ['fishing', (g) => g.pos[1] > 1.7 && g.mode === 'ground', 1.2, 0.2], ['boathouse', (g) => g.pos[0] > 17.8 && g.pos[2] > -26.5 && g.pos[2] < -25, 0.9, 0.12], ['breaker', (g) => g.levers.size === 1, 1.57, 0.25], ['shore', (g) => g.levers.size === 1 && g.pos[2] > -8, 0.2, 0.12],
    ['yard', (g) => g.pos[2] > 11 && g.pos[0] > 20, 0.9, 0.2], ['quay', (g) => g.pos[2] > 15 && g.pos[0] < 14 && g.pos[1] < 3, -1.57, 0.2], ['crate', (g) => g.shove && g.shove.time < 0.5 && g.pos[0] < -25, -1.1, 0.3], ['stack', (g) => g.levers.size === 2, 2.6, 0.3],
    ['leap', (g) => g.levers.size === 2 && g.pos[2] > 26.5 && g.mode === 'air', -0.3, 0.2], ['deck', (g) => g.levers.size === 2 && g.pos[2] > 33 && g.mode === 'ground', -0.8, 0.15], ['dark', (g) => g.powerOff, 1.9, 0.2],
    ['cub', (g) => g.cub, 1.3, 0.25], ['village', (g) => g.cub && g.pos[2] < 6 && g.pos[0] > 50, 3.14, 0.12], ['bridge', (g) => g.cub && g.pos[2] < -84, 3.14, 0.2], ['finale', (g) => g.ended, 0, 0.2],
  ] : level === 2 ? [
    ['thin', (g) => g.pos[2] > -31 && g.mode === 'ground', 0, 0.12], ['light', (g) => g.roaring > 0 && g.roaring < 0.9, 0.5, 0.1], ['ridge', (g) => g.pos[1] > 2.9 && g.mode === 'ground', -0.5, 0.15], ['deck', (g) => g.pos[1] > 8.9 && g.mode === 'ground', -0.35, 0.15],
    ['hold', (g) => g.pos[1] < 1.1 && g.pos[1] > 0.9 && g.mode === 'ground' && g.pos[2] > 20, 0.1, 0.2], ['crate', (g) => g.shove && g.shove.time < 0.5, -0.8, 0.3], ['engine', (g) => g.pos[2] > 44.5 && g.pos[1] < 2, 0, 0.15],
    ['piston', (g) => g.pos[1] > 3 && g.pos[2] > 57 && g.mode === 'ground', 0.5, 0.25], ['shaft', (g) => g.pos[1] > 11.5 && g.pos[1] < 12 && g.mode === 'ground', 2.2, 0.1], ['bridge', (g) => g.levers.has('breaker-bridge') && g.pos[2] < 58, 3.14, 0.12],
    ['balcony', (g) => g.pos[1] > 16.9 && g.pos[2] < 44, 3.14, 0.3], ['crane', (g) => Math.abs(g.pos[1] - 16.2) < 0.1 && g.pos[2] < 33 && g.mode === 'ground', 3.5, 0.35], ['dark', (g) => g.powerOff, 0.3, 0.3],
    ['cage', (g) => g.cub && g.pos[2] < 34, 2.6, 0.2], ['cub', (g) => g.cub && g.pos[2] < 12 && g.pos[1] < 10, 0.5, 0.2], ['finale', (g) => g.ended, 0, 0.2],
  ] : [
    ['shore', (g) => g.time > 1.2, 0, 0.2], ['leap', (g) => g.mode === 'air' && g.pos[2] > -51 && g.vel[1] < 1, 0.6, 0.15], ['beach', (g) => g.mode === 'ground' && g.pos[2] > -23.5, 0, 0.1],
    ['hang', (g) => g.mode === 'hang' && g.modeTime > 0.12, 0.7, 0.2], ['climb', (g) => g.mode === 'climb' && g.modeTime > 0.4 && g.pos[2] > -22, 0.9, 0.2], ['roar', (g) => g.roaring > 0 && g.roaring < 0.9, 0.5, 0.15],
    ['hall', (g) => g.pos[2] > -4 && g.mode === 'ground' && g.zone === 'The Frozen Hall', 0, 0.12], ['push', (g) => g.shove && g.shove.time < 0.5, -0.9, 0.35], ['ledge', (g) => g.levers.has('lever-cage'), 2, 0.45],
    ['heart', (g) => g.pos[2] > 17.5 && g.pos[0] < -20 && g.opened.has('gate-weights'), 0, 0.15], ['altar', (g) => g.placed.length === 1, 1, 0.25], ['pool', (g) => g.pos[0] > 17 && g.pos[0] < 19 && g.mode === 'ground', 1.57, 0.4],
    ['under', (g) => g.under && g.pos[0] > 27, 1.3, 0.1], ['cavern', (g) => g.pos[0] > 50 && g.mode === 'ground' && g.pos[1] < 3, 0.6, 0.15], ['crumble', (g) => g.crumbles.some((c) => c.time > 0.4), 0.5, 0.35],
    ['chute', (g) => g.pos[0] < 16 && g.pos[1] > 9, -1.57, 0.2], ['tunnel', (g) => g.pos[2] > 24 && g.placed.length === 2, 0, 0.12], ['station', (g) => g.pos[2] > 36.5, 0, 0.05],
    ['gantry', (g) => g.pos[1] > 7.3 && g.pos[2] > 47 && g.pos[0] > 12, 0.1, 0.25], ['drone', (g) => g.pos[2] > 72 && g.pos[1] < 3, 0.4, 0.1], ['valve', (g) => g.levers.has('valve-north'), 3.6, 0.3], ['cage', (g) => g.stationOff && g.pos[2] < 50 && g.pos[0] > -1 && g.hearts.length === 2, 0, 0.1],
    ['finale', (g) => g.ended, 0, 0.2],
  ];
  p.tick = (input) => { tick(input); for (const [name, when, yaw, pitch] of spots) if (!seen.has(name) && when(p.game)) { seen.add(name); marks.push([name, p.inputs.length, yaw, pitch]); } };
  for (const part of [LEVEL_1, LEVEL_2, LEVEL_3][level - 1]) part(p);
  await vite.close();
  marks.sort((a, b) => a[1] - b[1]);
  return { inputs: p.inputs, marks };
}
