import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { between, homeless, impure, imports, leaving, legacy, mayUse, ROOT, sources, upward, type Source } from './boundaries.ts';
import { BETWEEN_GAMES, UPWARD } from './known.ts';

const engine = sources(ROOT, 'arctic-engine'), games = sources(ROOT, 'games');
const at = (path: string, text: string): Source[] => [{ path, text }];

describe('the engine', () => {
  it('imports only itself and three', () => { expect(engine.length).toBeGreaterThan(5); expect(leaving(engine)).toEqual([]); });
  it('has a layer for every folder, and uses only what lies below, apart from a list that only gets shorter', () => { expect(homeless(engine)).toEqual([]); expect(upward(engine).sort()).toEqual([...UPWARD].sort()); });
  it('keeps drawing, the page, clocks and chance out of the rules', () => { expect(impure(engine)).toEqual([]); });
  it('has no legacy rendering', () => { expect(legacy(engine)).toEqual([]); });
  it('has the same three.js as every game', () => {
    const three = (file: string) => { const { dependencies = {}, devDependencies = {} } = JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as Record<string, Record<string, string> | undefined>; return [dependencies.three ?? devDependencies.three, devDependencies['@types/three']]; };
    const mine = three('arctic-engine/package.json'); expect(mine[0]).toMatch(/^\d+\.\d+\.\d+$/);
    for (const game of ['arctic-leap/game', 'ice-race', 'last-ice', 'last-bear-standing', 'arctic-rescue', 'bear-left-rally', 'charge-rage']) expect([game, ...three(`games/${game}/package.json`)]).toEqual([game, ...mine]);
  });
});

describe('the games', () => {
  // Also fails when an import on the list is gone: take its line out, so that it cannot come back.
  it('do not import from each other, apart from a list that only gets shorter', () => { expect(between(games).sort()).toEqual([...BETWEEN_GAMES].sort()); });
});

/** Text that imports these. Written this way so that tools which search this file for imports do not take the examples for real ones. */
const use = (...all: string[]) => all.map((to) => `import '${to}';`).join(' ');

describe('the check itself', () => {
  it('finds an import in every form', () => {
    const forms = ["import { a } from '../x.ts';", "import type { a } from '../x.ts';", "import '../x.ts';", "export * from '../x.ts';", "await import('../x.ts')", "typeof import('../x.ts')", "import {\n  a,\n  b,\n} from '../x.ts';", "/** Words. */ import { a } from '../x.ts';", "import a from '../x.ts?raw';"];
    for (const f of forms) expect(imports({ path: 'games/a/src/y.ts', text: f }), f).toEqual(['games/a/x.ts']);
    expect(imports({ path: 'games/a/y.ts', text: "/** import { a } from './x.ts'; */\n  // import './x.ts'\n" })).toEqual([]);
  });
  it('refuses planted faults', () => {
    for (const to of ['../../games/ice-race/src/view/sky.ts', '../../3d-factory/x.ts', 'ws', 'node:fs', 'lodash']) expect(leaving(at('arctic-engine/sky/a.ts', use(to))), to).toHaveLength(1);
    expect(leaving(at('arctic-engine/server/a.ts', use('node:http', 'ws')))).toEqual([]);
    expect(leaving(at('arctic-engine/sky/a.ts', use('three/tsl', '../tsl/noise.ts')))).toEqual([]);
    expect(homeless(at('arctic-engine/stuff/a.ts', ''))).toEqual(['stuff']);
    expect(upward(at('arctic-engine/gpu/a.ts', use('../picture/b.ts')))).toHaveLength(1);
    expect(upward(at('arctic-engine/water/a.ts', use('../sky/b.ts')))).toHaveLength(1);
    for (const bad of [use('three'), use('../contracts/light.ts'), 'const t = Date.now();', 'const r = Math.random();', 'setTimeout(f, 1);', 'document.title;', 'window.x;', 'sessionStorage.x;', 'new WebSocket(a);']) expect(impure([...at('arctic-engine/sim/a.ts', bad), ...at('arctic-engine/contracts/light.ts', "import type { Node } from 'three/webgpu';")]), bad).toHaveLength(1);
    expect(impure(at('arctic-engine/server/a.ts', 'const t = Date.now();'))).toEqual([]);
    expect(impure(at('arctic-engine/net/a.ts', 'new WebSocket(location.href); sessionStorage.x;'))).toEqual([]); expect(impure(at('arctic-engine/net/a.ts', 'document.title;'))).toHaveLength(1);
    for (const bad of ['new WebGLRenderer()', 'new RawShaderMaterial({})', 'm.onBeforeCompile = f', 'void main() {}', 'glslFn(`x`)']) expect(legacy(at('arctic-engine/gpu/a.ts', bad)), bad).toHaveLength(1);
    expect(between(at('games/last-ice/src/a.ts', use('../../ice-race/src/view/sky.ts')))).toEqual(['games/last-ice/src/a.ts -> games/ice-race/src/view/sky.ts']);
    expect(between(at('games/arctic-rescue/view/a.ts', use('../../ice-race/src/view/sky.ts')))).toHaveLength(1);
    expect(between(at('games/last-ice/src/a.ts', use('./b.ts', '../../../arctic-engine/tsl/noise.ts')))).toEqual([]);
  });
  it('knows the layers', () => {
    for (const [a, b] of [['sky', 'tsl'], ['tsl', 'gpu'], ['picture', 'sky'], ['debug', 'picture'], ['client', 'debug'], ['client', 'net'], ['server', 'net'], ['net', 'core'], ['water', 'sim'], ['core', 'contracts']] as const) { expect(mayUse(a, b), `${a} ${b}`).toBe(true); expect(mayUse(b, a), `${b} ${a}`).toBe(false); }
    expect(mayUse('core', 'sim')).toBe(true);
    for (const [a, b] of [['picture', 'server'], ['server', 'tsl'], ['net', 'server'], ['water', 'sky'], ['camera', 'gpu'], ['debug', 'e2e']] as const) expect(mayUse(a, b), `${a} ${b}`).toBe(false);
  });
});
