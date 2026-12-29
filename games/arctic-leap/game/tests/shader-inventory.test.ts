import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { readShaderSources, scanShaderInventory } from '../ci/shader-inventory';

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
    const sources = readShaderSources(fileURLToPath(new URL('../src/', import.meta.url)));
    const report = scanShaderInventory(sources);
    expect(report.scannedFiles).toBe(Object.keys(sources).length);
    expect(report.scannedFiles).toBeGreaterThan(0);
    for (const path of ['fur-shader.ts', 'snow.ts', 'film.ts', 'sky.ts', 'ocean.ts', 'scenery.ts',
      'effects/materials.ts', 'cues.ts', 'pack-ice.ts']) {
      // Retire these expectations only with reviewed replacement and evidence.
      expect(report.legacyRoots).toContain('rendering/' + path);
    }
    expect(report.legacyConsumers).toContain('rendering/fur.ts');
    expect(report.files.find(file => file.path === 'rendering/shaders/noise.ts')?.signals.tsl).toBeDefined();
    expect(report.files.find(file => file.path === 'rendering/shaders/optics.ts')?.signals.tsl).toBeDefined();
  });
});
