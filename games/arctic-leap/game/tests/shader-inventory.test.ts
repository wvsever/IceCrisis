import { describe, expect, it } from 'vitest';
import { readShaderSources, scanShaderInventory } from '../ci/shader-inventory';
import { retirementGaps, REVIEWED, sharedWithNodes } from '../ci/shader-retirement';

describe('WG-03 shader inventory', () => {
  it('finds legacy patches, inline and standalone shader source, TSL and native WGSL', () => {
    const report = scanShaderInventory({
      'legacy.ts': 'import { ShaderMaterial } from "three";\nmaterial.onBeforeCompile = patch;',
      'nodes.ts': 'import { float } from "three/tsl";\nconst mat = new MeshStandardNodeMaterial();',
      'inline.ts': 'const source = /* glsl */ `void main() {}`;',
      'standalone.vert': 'void main() {}',
      'compute.wgsl': '@compute fn main() {}',
    });
    expect(report.legacyRoots).toEqual(['inline.ts', 'legacy.ts', 'standalone.vert']);
    expect(report.files.find(file => file.path === 'legacy.ts')?.signals).toEqual({ legacyMaterial: [1], legacyPatch: [2] });
    expect(report.files.find(file => file.path === 'nodes.ts')?.signals.tsl).toEqual([1, 2]);
    expect(report.files.find(file => file.path === 'compute.wgsl')?.signals.nativeWgsl).toEqual([1]);
  });

  it('reports static transitive dependencies and consumers, cycles and unresolved edges deterministically', () => {
    const sources = {
      'render/legacy.ts': 'import {\n helper\n} from "./helper";\nnew ShaderMaterial();',
      'render/helper.ts': 'export { x } from "./legacy.js";\nimport "./missing";',
      'main.ts': 'const load = () => import("./render/legacy");',
      'app.ts': 'import "./main";',
      'unrelated.ts': 'const x = 1;',
    };
    const report = scanShaderInventory(sources);
    expect(report).toEqual(scanShaderInventory(Object.fromEntries(Object.entries(sources).reverse())));
    expect(report.legacyRoots).toEqual(['render/legacy.ts']);
    expect(report.legacyDependencies).toEqual(['render/helper.ts', 'render/legacy.ts']);
    expect(report.legacyConsumers).toEqual(['app.ts', 'main.ts', 'render/helper.ts', 'render/legacy.ts']);
    expect(report.files.find(file => file.path === 'render/helper.ts')?.unresolvedLocalImports).toEqual(['./missing']);
  });

  it('scans actual checked-out source and keeps all previously documented live legacy families visible', () => {
    const sources = readShaderSources();
    const report = scanShaderInventory(sources);
    expect(report.scannedFiles).toBe(Object.keys(sources).length);
    expect(report.scannedFiles).toBeGreaterThan(0);
    for (const path of ['fur-shader.ts', 'snow.ts', 'film.ts', 'sky.ts', 'ocean.ts', 'scenery.ts',
      'effects/materials.ts', 'cues.ts', 'pack-ice.ts']) {
      // Retire these expectations only with reviewed replacement and evidence.
      expect(report.legacyRoots).toContain('rendering/' + path);
    }
    expect(report.legacyConsumers).toContain('rendering/fur.ts');
    expect(report.files.find(file => file.path === 'rendering/shaders/surface.ts')?.signals.tsl).toBeDefined();
    expect(report.files.find(file => file.path === 'rendering/shaders/cloud-slab.ts')?.signals.tsl).toBeDefined();
  });

  it('has a reviewed counterpart in the live node scene for every legacy shader, and no shader that nobody has reviewed', () => {
    const report = scanShaderInventory(readShaderSources());
    expect(retirementGaps(report)).toEqual([]);
    // Retire these only with reviewed replacement and evidence. What the node scene still imports from them has to move out first.
    expect(sharedWithNodes(report)).toEqual(['effects/materials.ts', 'film.ts', 'fur-shader.ts', 'moonlit-fish.ts', 'ocean.ts', 'pack-ice.ts', 'sky.ts'].map((path) => 'rendering/' + path));
  });

  it('keeps the reviewed fur provenance observer visible without allowing shader installation', () => {
    const path = 'assets/bear-provenance.ts';
    const sources = readShaderSources();
    const code = sources[path]!;
    expect(REVIEWED[path]?.role).toBe('observer');
    expect(scanShaderInventory({ [path]: code }).legacyRoots).toEqual([path]);
    expect(code).not.toMatch(/\.(?:onBeforeCompile|customProgramCacheKey)\s*=(?!=)/);
    expect(code).not.toMatch(/\.onBeforeCompile\s*\(/);
    const injected = scanShaderInventory({ [path]: code + '\nnew ShaderMaterial();' });
    expect(retirementGaps(injected, { [path]: { role: 'observer' } })).toEqual([
      path + ': provenance observer contains non-observation shader markers',
    ]);
  });

  it('a file that only mentions legacy things has them in comments', () => {
    const sources = readShaderSources();
    for (const [path, { role }] of Object.entries(REVIEWED)) if (role === 'mention') {
      const code = sources['rendering/' + path]!.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      expect(scanShaderInventory({ [path]: code }).legacyRoots, path).toEqual([]);
    }
  });

  it('reports unreviewed, vanished, missing and unloaded shaders', () => {
    const report = scanShaderInventory({
      'rendering/node-scene.ts': 'import "./used";', 'rendering/used.ts': '', 'rendering/idle.ts': '',
      'rendering/old.ts': 'new ShaderMaterial();', 'rendering/new.ts': 'new ShaderMaterial();', 'rendering/tool.ts': 'new ShaderMaterial();',
    });
    expect(retirementGaps(report, { 'old.ts': { role: 'material', nodes: ['used.ts'] }, 'new.ts': { role: 'material', nodes: ['used.ts'] },
      'tool.ts': { role: 'material', nodes: ['used.ts'] } })).toEqual([]);
    expect(retirementGaps(report, { 'old.ts': { role: 'material', nodes: ['idle.ts', 'none.ts'] }, 'gone.ts': { role: 'source' }, 'tool.ts': { role: 'renderer' } })).toEqual([
      'rendering/new.ts: legacy shader code that nobody has reviewed',
      'rendering/old.ts: the node scene does not load its counterpart idle.ts',
      'rendering/old.ts: its counterpart none.ts does not exist',
      'rendering/gone.ts: reviewed as legacy, but its markers are gone',
      'rendering/gone.ts: no counterpart named',
      'rendering/tool.ts: reviewed as free of shaders, but has some',
    ]);
  });
});
