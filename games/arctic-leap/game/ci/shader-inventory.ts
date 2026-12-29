import { readdirSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceExtension = /\.(?:[cm]?[jt]sx?|glsl|vert|frag|wgsl)$/i;
const signals = {
  legacyMaterial: /\b(?:RawShaderMaterial|ShaderMaterial)\b/,
  legacyPatch: /\b(?:onBeforeCompile|customProgramCacheKey|ShaderChunk)\b/,
  legacySource: /\b(?:vertexShader|fragmentShader|GLSL3|glslFn)\b|\/\*\s*glsl\s*\*\/|#include\s*<\w+>/i,
  nativeWgsl: /\b(?:wgslFn|createShaderModule)\b|\/\*\s*wgsl\s*\*\//i,
  tsl: /['"]three\/tsl['"]|\b\w*NodeMaterial\b/,
  legacyRenderer: /\bWebGLRenderer\b/,
  nodeRenderer: /\bWebGPURenderer\b/,
} as const;
type Signal = keyof typeof signals;
type Hits = Partial<Record<Signal, number[]>>;
export interface InventoryFile {
  path: string;
  signals: Hits;
  imports: string[];
  unresolvedLocalImports: string[];
}
export interface ShaderInventory {
  schema: 1;
  scannedFiles: number;
  files: InventoryFile[];
  legacyRoots: string[];
  legacyDependencies: string[];
  legacyConsumers: string[];
}
const sorted = (values: Iterable<string>) => [...new Set(values)].sort();

/** Static lexical candidates, not an AST, runtime import trace or proof of shader execution.
 * Includes type-only imports and comments deliberately (review rather than hide candidates).
 * Only literal relative module specifiers are resolved. */
function localSpecifiers(source: string): string[] {
  const pattern = /\b(?:import\s*\(\s*|import\s+|(?:import|export)\s+(?:(?!;|\b(?:import|export)\b)[\s\S])*?\bfrom\s*)['"](\.[^'"\r\n]+)['"]/g;
  return sorted([...source.matchAll(pattern)].map(match => match[1]!));
}

export function scanShaderInventory(sources: Readonly<Record<string, string>>): ShaderInventory {
  const paths = Object.keys(sources).sort();
  const known = new Set(paths);
  const files = paths.map(path => {
    const source = sources[path]!;
    const hits: Hits = {};
    const lines = source.split(/\r?\n/);
    for (const [kind, pattern] of Object.entries(signals) as [Signal, RegExp][]) {
      const matched = lines.flatMap((line, i) => pattern.test(line) ? [i + 1] : []);
      if (matched.length) hits[kind] = matched;
    }
    if (/\.(?:glsl|vert|frag)$/i.test(path)) (hits.legacySource ??= [1]);
    if (/\.wgsl$/i.test(path)) (hits.nativeWgsl ??= [1]);
    const imports: string[] = [], unresolvedLocalImports: string[] = [];
    for (const specifier of localSpecifiers(source)) {
      const target = posix.normalize(posix.join(posix.dirname(path), specifier));
      const candidates = [target, ...['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts', '.cjs', '.cts'].map(ext => target + ext),
        target.replace(/\.js$/, '.ts'), target.replace(/\.mjs$/, '.mts'), target.replace(/\.cjs$/, '.cts'),
        ...['ts', 'tsx', 'js', 'jsx', 'mjs', 'mts', 'cjs', 'cts'].map(ext => target + '/index.' + ext)];
      const resolved = candidates.find(candidate => known.has(candidate));
      if (resolved) imports.push(resolved);
      else unresolvedLocalImports.push(specifier);
    }
    return { path, signals: hits, imports: sorted(imports), unresolvedLocalImports: sorted(unresolvedLocalImports) };
  });
  const legacyRoots = files.filter(file => file.signals.legacyMaterial || file.signals.legacyPatch ||
    file.signals.legacySource || file.signals.legacyRenderer).map(file => file.path);
  const forward = new Map(files.map(file => [file.path, file.imports]));
  const reverse = new Map<string, string[]>();
  for (const file of files) for (const dependency of file.imports) {
    const consumers = reverse.get(dependency) ?? [];
    consumers.push(file.path);
    reverse.set(dependency, consumers);
  }
  const closure = (edges: Map<string, string[]>) => {
    const visited = new Set(legacyRoots), pending = [...legacyRoots];
    while (pending.length) for (const adjacent of edges.get(pending.pop()!) ?? []) {
      if (!visited.has(adjacent)) { visited.add(adjacent); pending.push(adjacent); }
    }
    return sorted(visited);
  };
  return { schema: 1, scannedFiles: files.length, files, legacyRoots,
    legacyDependencies: closure(forward), legacyConsumers: closure(reverse) };
}

/** Read the complete source tree without following symlinks or including build output. */
export function readShaderSources(root: string): Record<string, string> {
  const sources: Record<string, string> = Object.create(null);
  function visit(relative: string) {
    for (const entry of readdirSync(resolve(root, relative), { withFileTypes: true })) {
      const path = posix.join(relative, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && sourceExtension.test(entry.name)) sources[path] = readFileSync(resolve(root, path), 'utf8');
      else if (entry.isSymbolicLink()) throw Error('Unscanned symbolic link: ' + path);
    }
  }
  visit('');
  return sources;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../src/', import.meta.url));
  process.stdout.write(JSON.stringify(scanShaderInventory(readShaderSources(root)), null, 2) + '\n');
}
