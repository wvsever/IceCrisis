import type { ShaderInventory } from './shader-inventory.ts';

/** What a file with a legacy marker was found to be when somebody read it.
 * - material: draws with WebGLRenderer only. `nodes` are its counterparts for WebGPURenderer.
 * - source: GLSL text or numbers that legacy materials are put together from. `nodes` carry the same law in TSL.
 * - renderer: runs WebGLRenderer or measures it, and holds no shader.
 * - observer: reads existing shader hooks for provenance without creating or replacing shaders.
 * - mention: only a comment names something legacy. */
interface Review { role: 'material' | 'source' | 'renderer' | 'observer' | 'mention'; nodes?: readonly string[] }

/** Every legacy root of the inventory, reviewed. A new one fails `retirementGaps` until it is entered here, and so does an entry
 * whose file has lost its markers: removing a legacy shader needs the evidence of docs/wg03-legacy-inventory.md first. */
export const REVIEWED: Readonly<Record<string, Review>> = {
  'assets/bear-provenance.ts': { role: 'observer' },
  'cues.ts': { role: 'material', nodes: ['cue-node.ts'] },
  'effects/materials.ts': { role: 'material', nodes: ['effects/air-node.ts', 'effects/foam-node.ts', 'effects/print-node.ts', 'effects/snowfall-node.ts'] },
  'film.ts': { role: 'material', nodes: ['webgpu-lighting.ts', 'shaders/atmosphere.ts'] },
  'fur-shader.ts': { role: 'material', nodes: ['arctic-engine/creatures/fur-node.ts'] },
  'moonlit-fish.ts': { role: 'material', nodes: ['fish-node.ts'] },
  'ocean.ts': { role: 'material', nodes: ['ocean-node.ts'] },
  'pack-ice.ts': { role: 'material', nodes: ['pack-node.ts'] },
  'scenery.ts': { role: 'material', nodes: ['far-berg-node.ts', 'panorama-node.ts', 'slush-node.ts', 'brash-node.ts'] },
  'sky.ts': { role: 'material', nodes: ['webgpu-lighting.ts', 'node-night-sky.ts', 'node-moon.ts'] },
  'snow.ts': { role: 'material', nodes: ['snow-node.ts'] },
  'atmospheric-scattering.ts': { role: 'source', nodes: ['shaders/scattering.ts'] },
  'aurora.ts': { role: 'source', nodes: ['aurora-node.ts'] },
  'contact.ts': { role: 'source', nodes: ['snow-node.ts'] },
  'water-surface.ts': { role: 'source', nodes: ['ocean-surface-node.ts'] },
  'graphics.ts': { role: 'renderer' }, 'lod.ts': { role: 'renderer' }, 'prepare.ts': { role: 'renderer' }, 'stats.ts': { role: 'renderer' },
  'effects/foam-node.ts': { role: 'mention' }, 'effects/snowfall-node.ts': { role: 'mention' },
  'far-berg-node.ts': { role: 'mention' }, 'fur-node-skin.ts': { role: 'mention' },
};

const FOLDER = 'rendering/', ENTRY = FOLDER + 'node-scene.ts';
const reviewPath = (name: string) => name.startsWith('assets/') ? name : FOLDER + name;

/** Everything that the node renderer loads, by static imports. */
export function nodePath({ files }: ShaderInventory): Set<string> {
  const imports = new Map(files.map((file) => [file.path, file.imports])), found = new Set<string>(), left = [ENTRY];
  for (let path = left.pop(); path !== undefined; path = left.pop()) {
    if (found.has(path) || !imports.has(path)) continue;
    found.add(path);
    left.push(...imports.get(path)!);
  }
  return found;
}

/** Legacy materials that the node renderer still imports something from: these files cannot simply be deleted with WebGLRenderer. */
export const sharedWithNodes = (report: ShaderInventory) => {
  const path = nodePath(report);
  return report.legacyRoots.filter((root) => path.has(root) && REVIEWED[root.slice(FOLDER.length)]?.role === 'material').sort();
};

/** What stands between the inventory and its review, in words; empty when they agree. Says nothing about looks or speed. */
export function retirementGaps(report: ShaderInventory, reviewed = REVIEWED): string[] {
  const gaps: string[] = [], live = nodePath(report), files = new Map(report.files.map((file) => [file.path, file]));
  const reviewedPaths = new Set(Object.keys(reviewed).map(reviewPath));
  for (const root of report.legacyRoots) if (!reviewedPaths.has(root)) gaps.push(`${root}: legacy shader code that nobody has reviewed`);
  for (const [name, { role, nodes }] of Object.entries(reviewed)) {
    const path = reviewPath(name), signals = files.get(path)?.signals ?? {};
    if (!report.legacyRoots.includes(path)) gaps.push(`${path}: reviewed as legacy, but its markers are gone`);
    const drawn = signals.legacyMaterial || signals.legacyPatch || signals.legacySource;
    if (role === 'observer' && (!signals.legacyPatch || signals.legacyMaterial || signals.legacySource || signals.legacyRenderer))
      gaps.push(`${path}: provenance observer contains non-observation shader markers`);
    if (role === 'renderer' && drawn) gaps.push(`${path}: reviewed as free of shaders, but has some`);
    if ((role === 'material' || role === 'source') && !nodes?.length) gaps.push(`${path}: no counterpart named`);
    for (const node of nodes ?? []) {
      // The inventory holds only the files of this game; one of the engine counts when a file of the node scene imports it.
      if (node.startsWith('arctic-engine/')) {
        if (![...live].some((file) => files.get(file)?.unresolvedLocalImports.some((path) => path.endsWith('/' + node)))) gaps.push(`${path}: the node scene does not load its counterpart ${node}`);
        continue;
      }
      const counterpart = files.get(FOLDER + node);
      if (!counterpart) gaps.push(`${path}: its counterpart ${node} does not exist`);
      else if (!live.has(FOLDER + node)) gaps.push(`${path}: the node scene does not load its counterpart ${node}`);
    }
  }
  return gaps;
}
