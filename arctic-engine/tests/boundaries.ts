/** Who may import what, in the engine and between the games. Reads files and runs none of them. Every rule gives a list of faults in words. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE = /\.[cm]?[jt]sx?$/, SKIPPED = /^(?:node_modules|dist.*|test-results|__pycache__|\..+)$/;
export interface Source { /** Path from the top of the repository, with forward slashes. */ path: string; text: string }

/** All code below a folder of the repository at `root`. */
export function sources(root: string, folder: string): Source[] {
  const found: Source[] = [], walk = (at: string) => {
    for (const e of readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = join(at, e.name);
      if (e.isDirectory()) { if (!SKIPPED.test(e.name)) walk(file); } else if (CODE.test(e.name)) found.push({ path: relative(root, file).split(sep).join('/'), text: readFileSync(file, 'utf8') });
    }
  };
  const top = resolve(root, folder); if (!existsSync(top) || !statSync(top).isDirectory()) throw new Error(`No folder ${folder}`);
  walk(top); return found;
}

/** Without comments on lines of their own. One at the end of a line stays, because text may hold the same signs. */
const code = (text: string) => text.replace(/^[ \t]*(?:\/\*[\s\S]*?\*\/|\/\/.*)/gm, '');
const IMPORT = /(?:\bfrom|\bimport|\b(?:import|require|import\.meta\.glob)\s*(?:<[^>()]*>)?\s*\(\s*\[?)\s*(['"`])([^'"`\n]+)\1/g;
/** What a file imports: `./x.ts` as a path from the top of the repository, packages as they are. */
export function imports({ path, text }: Source): string[] {
  return [...code(text).matchAll(IMPORT)].map(([, , to]) => to!.split('?')[0]!).map((to) => (to.startsWith('.') ? posix.normalize(posix.join(posix.dirname(path), to)) : to));
}

const ENGINE = 'arctic-engine/', inEngine = (p: string) => p.startsWith(ENGINE), moduleOf = (p: string) => p.slice(ENGINE.length).split('/')[0]!;
/** Tests, the tools for them and settings may use any package. No module may use them. */
const TOOLS = ['tests', 'e2e'], isTool = (p: string) => !p.slice(ENGINE.length).includes('/') || TOOLS.includes(moduleOf(p));

const PURE = ['core', 'sim'], RULES = [...PURE, 'net', 'server'], SCENES = ['water', 'ice', 'land', 'sky', 'light', 'creatures', 'effects', 'built', 'visibility'];
/** From below to above. A module uses its own layer and those below; see docs/architecture.md. */
const LAYERS: readonly (readonly string[])[] = [['contracts'], PURE, ['net', 'server'], ['assets', 'audio', 'input', 'camera'], ['gpu'], ['tsl'], SCENES, ['picture'], ['debug']];
const layerOf = (module: string) => LAYERS.findIndex((l) => l.includes(module));
/** Whether files in module `a` may import from module `b`. */
export function mayUse(a: string, b: string): boolean {
  if (a === b || b === 'contracts') return true;
  if (TOOLS.includes(b)) return false;
  // The browser must not get the server, and what the scenes share is passed in by the game.
  if (b === 'server' || (SCENES.includes(a) && SCENES.includes(b))) return false;
  if (a === 'net') return PURE.includes(b);
  return layerOf(a) >= layerOf(b);
}

/** Imports that leave the engine or reach a package that is not for it. */
export const leaving = (all: readonly Source[]) => all.filter((f) => !isTool(f.path)).flatMap((f) => imports(f)
  .filter((to) => !(inEngine(to) || /^three(?:\/|$)/.test(to) || (moduleOf(f.path) === 'server' && /^(?:node:|ws$)/.test(to)))).map((to) => `${f.path} -> ${to}`));
/** Folders that no layer has. */
export const homeless = (all: readonly Source[]) => [...new Set(all.filter((f) => !isTool(f.path)).map((f) => moduleOf(f.path)))].filter((m) => layerOf(m) < 0);
/** Imports from a module that is not below. */
export const upward = (all: readonly Source[]) => all.filter((f) => !isTool(f.path)).flatMap((f) => imports(f).filter((to) => inEngine(to) && !mayUse(moduleOf(f.path), moduleOf(to))).map((to) => `${f.path} -> ${to}`));

const PAGE = /(?<![.\w])(?:document|window|navigator)\s*[.[]|\brequestAnimationFrame\b/;
/** The connection may ask for its address and keep the word that gives a tab its player back, and it needs a clock. The server needs one too. */
const OUTSIDE = /(?<![.\w])(?:location|localStorage|sessionStorage|fetch|WebSocket)\b|\bMath\.random\b|\bcrypto\b|\bDate\b|\bperformance\b|\bset(?:Timeout|Interval)\b/;
/** Rules that draw or look at the page, and in core and sim also those that look at a clock, at chance or at the browser. Files that use `three` through a contract count too. */
export function impure(all: readonly Source[]): string[] {
  const draws = new Set(all.filter((f) => imports(f).some((to) => /^three(?:\/|$)/.test(to))).map((f) => f.path));
  return all.filter((f) => !isTool(f.path) && RULES.includes(moduleOf(f.path))).flatMap((f) => {
    const text = code(f.text), why: string[] = [];
    if (draws.has(f.path) || imports(f).some((to) => draws.has(to))) why.push('three');
    if (PAGE.test(text)) why.push('the page');
    if (PURE.includes(moduleOf(f.path)) && OUTSIDE.test(text)) why.push('a clock, chance or the browser');
    return why.map((w) => `${f.path}: ${w}`);
  });
}

/** What may not come back: see the WebGPU-first policy in the AGENTS.md of the repository. */
const LEGACY = /\bWebGLRenderer\b|\b(?:Raw)?ShaderMaterial\b|\bonBeforeCompile\b|\bShader(?:Chunk|Lib)\b|\bEffectComposer\b|\bgl_[A-Z]\w+|#include\s*<|\bvoid\s+main\s*\(|\bglslFn\b/;
export const legacy = (all: readonly Source[]) => all.filter((f) => !isTool(f.path) && LEGACY.test(code(f.text))).map((f) => f.path);

const gameOf = (p: string) => /^games\/([^/]+)\//.exec(p)?.[1];
/** Imports from one game into another. All games may use games/common/, but it may use none of them. */
export const between = (all: readonly Source[]) => all.flatMap((f) => { const from = gameOf(f.path); return imports(f).filter((to) => { const g = gameOf(to); return from && g && g !== from && g !== 'common'; }).map((to) => `${f.path} -> ${to}`); });

export const ROOT = join(fileURLToPath(import.meta.url), '../../..');
