import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

// Independent CPU oracle for the documented periodic lattice polynomial.
// Deliberately use scalar JS arithmetic, not TSL nodes or GPU-generated values.
const wrapNoise = (x: number) => ((x % 251) + 251) % 251;
function lattice(x: number, y: number) {
  const a = wrapNoise(Math.floor(x)), b = wrapNoise(Math.floor(y));
  const n = wrapNoise(a * 73 + b * 157 + a * b * 17);
  return wrapNoise(n * n * 13 + n * 97 + 19) / 251;
}
function valueNoise(x: number, y: number) {
  const a = Math.floor(x), b = Math.floor(y);
  const sx = x - a, sy = y - b;
  const u = sx * sx * (3 - 2 * sx), v = sy * sy * (3 - 2 * sy);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  return lerp(lerp(lattice(a, b), lattice(a + 1, b), u),
    lerp(lattice(a, b + 1), lattice(a + 1, b + 1), u), v);
}
function noiseOracle(x: number, y: number) {
  return [lattice(x, y), valueNoise(x, y),
    (valueNoise(x, y) + 0.5 * valueNoise(x * 2 + 17, y * 2 + 31)
      + 0.25 * valueNoise(x * 4 + 51, y * 4 + 93)) / 1.75];
}

for (const backend of ['webgl2', 'webgpu'] as const) {
  test('GPU-02 shared TSL graph on actual ' + backend, async ({ page }, info) => {
    const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
    try {
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw Error('No fixture TCP address');
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}/e2e/fixtures/shader-foundation.html`);
      await page.waitForFunction(() => 'shaderWitness' in window);
      const result = await page.evaluate(async requested => {
        const fixture = window as unknown as { shaderWitness(backend: string): Promise<{ requested: string; actual?: string; status: string; reason?: string; first?: number[]; second?: number[]; afterRejected?: number[]; rejected?: boolean; nativeRejected?: boolean; texturePixel?: number[]; textureAfterRejected?: number[]; textureChangeRejected?: boolean; textureRetained?: boolean; opticsPixel?: number[]; extinctionPixel?: number[]; compute?: boolean; nativeDiagnostics?: { messages?: { type: string; message: string; line: number }[]; validation?: string | null; log?: string; positive?: { status: string }; bad?: { status: string; phase?: string; vertex?: { compiled: boolean }; fragment?: { compiled: boolean } }; badLink?: { status: string; phase?: string; vertex?: { compiled: boolean }; fragment?: { compiled: boolean }; linkLog?: string }; programPreserved?: boolean }; dispatch?: { status: string; plan: { status: string; count?: number; workgroups?: number; storageBytes?: number; paddedInvocations?: number }; oversized?: string; values?: number[] } }> };
        return fixture.shaderWitness(requested);
      }, backend);
      await info.attach('shader-backend-witness', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
      if (backend === 'webgpu' && result.status === 'unsupported') test.skip(true, result.reason);
      expect(result.actual).toBe(backend);
      expect(result.status).toBe('rendered');
      expect(result.first![0]).toBeGreaterThan(result.first![1] + 20);
      expect(result.second![1]).toBeGreaterThan(result.second![0] + 20);
      expect(result.afterRejected).toEqual(result.second);
      expect(result.rejected).toBe(true);
      expect(result.nativeRejected).toBe(true);
      expect(result.texturePixel![0]).toBeGreaterThan(result.texturePixel![1] + 30);
      expect(result.textureAfterRejected).toEqual(result.texturePixel);
      expect(result.textureChangeRejected).toBe(true);
      expect(result.textureRetained).toBe(true);
      // Monotonic channel relationships survive linear-to-display conversion;
      // use wide margins instead of assuming exact backend quantization.
      const optics = result.opticsPixel!;
      expect(optics[1]).toBeGreaterThan(optics[2] + 40);
      expect(optics[2]).toBeGreaterThan(optics[0] + 20);
      const extinction = result.extinctionPixel!;
      expect(extinction[1]).toBeGreaterThan(extinction[2] + 40);
      expect(extinction[0]).toBeGreaterThan(extinction[2] + 40);
      expect(result.compute).toBe(backend === 'webgpu');
      if (backend === 'webgpu') {
        expect(result.nativeDiagnostics?.messages?.some(m => m.type === 'error' && m.message.length > 0)).toBe(true);
        expect(result.dispatch?.status).toBe('executed');
        expect(result.dispatch?.plan).toMatchObject({ status: 'ready', count: 65, workgroups: 5, storageBytes: 260, paddedInvocations: 80 });
        expect(result.dispatch?.oversized).toBe('rejected');
        expect(result.dispatch?.values).toEqual(Array.from({ length: 65 }, (_, i) => i * 3 + 7));
      } else {
        expect(result.nativeDiagnostics?.log).toBeTruthy();
        expect(result.nativeDiagnostics?.positive).toMatchObject({ status: 'linked' });
        expect(result.nativeDiagnostics?.bad).toMatchObject({ status: 'rejected', phase: 'compile', vertex: { compiled: false }, fragment: { compiled: true } });
        expect(result.nativeDiagnostics?.badLink).toMatchObject({ status: 'rejected', phase: 'link', vertex: { compiled: true }, fragment: { compiled: true } });
        expect(result.nativeDiagnostics?.badLink?.linkLog).toBeTruthy();
        expect(result.nativeDiagnostics?.programPreserved).toBe(true);
        expect(result.dispatch?.status).toBe('unsupported');
        expect(result.dispatch?.plan.status).toBe('unsupported');
      }
      expect(errors).toEqual([]);
      // Separate page/fixture so GPU-09 can independently maintain the
      // original backend and optical witness implementation.
      await page.goto(`http://127.0.0.1:${address.port}/e2e/fixtures/shader-normals.html`);
      await page.waitForFunction(() => 'normalWitness' in window);
      const normals = await page.evaluate(async requested => {
        const fixture = window as unknown as { normalWitness(backend: string): Promise<{
          actual: string; compile: { status: string }; negative: { status: string; reason?: string };
          flat: number[]; perturbed: number[]; afterRejected: number[]; invalidStrength: boolean;
          invalidColorSpace: boolean; replacementRejected: boolean; textureRetained: boolean;
          noiseSamples: { point: number[]; pixel: number[] }[];
          scalarSamples: { point: number[]; pixel: number[] }[];
          generated: { status: string; modules: number; totalCharacters: number; shaders: { language: string; stage: string; label: string; sha256: string; error: string | null; messages: { type: string }[]; metrics: { characters: number; lines: number; textureCallSites: number; textureDeclarations: number } }[] };
          orm: { budget: { status: string }; overBudget: { status: string }; ormPbrPixel: number[]; ormAfterRejected: number[]; ormPixel: number[]; ormNoAo: number[]; ormReplacementRejected: boolean; ormTextureRetained: boolean };
        }> };
        return fixture.normalWitness(requested);
      }, backend);
      await info.attach('shader-normal-graph-witness', { body: JSON.stringify(normals, null, 2), contentType: 'application/json' });
      expect(normals.actual).toBe(backend);
      expect(normals.compile.status).toBe('completed');
      expect(normals.perturbed[0]).toBeGreaterThan(normals.flat[0] + 10);
      expect(normals.afterRejected).toEqual(normals.perturbed);
      expect(normals.invalidStrength).toBe(true);
      expect(normals.invalidColorSpace).toBe(true);
      expect(normals.replacementRejected).toBe(true);
      expect(normals.textureRetained).toBe(true);
      expect(normals.noiseSamples).toHaveLength(8);
      for (const { point, pixel } of normals.noiseSamples) {
        const expected = noiseOracle(point[0]!, point[1]!);
        expect(pixel).toHaveLength(4);
        for (let c = 0; c < 3; c++) expect(Math.abs(pixel[c]! - expected[c]! * 255)).toBeLessThanOrEqual(3);
        expect(pixel[3]).toBe(255);
      }
      const pixels = normals.noiseSamples.map(s => s.pixel);
      expect(pixels[3]).toEqual(pixels[0]);
      expect(pixels[4]).toEqual(pixels[1]);
      expect(pixels[7]).toEqual(pixels[1]);
      expect(new Set(pixels.map(p => p.join(','))).size).toBeGreaterThan(3);
      expect(normals.scalarSamples).toHaveLength(normals.noiseSamples.length);
      for (let i = 0; i < normals.noiseSamples.length; i++) {
        const optimized = normals.noiseSamples[i]!, scalar = normals.scalarSamples[i]!;
        expect(optimized.point).toEqual(scalar.point);
        for (let c = 0; c < 4; c++) expect(Math.abs(optimized.pixel[c]! - scalar.pixel[c]!)).toBeLessThanOrEqual(1);
      }
      const orm = normals.orm;
      expect(orm.budget.status).toBe('within-budget');
      expect(orm.overBudget.status).toBe('rejected');
      expect(orm.ormPbrPixel[3]).toBe(255);
      expect(orm.ormAfterRejected).toEqual(orm.ormPbrPixel);
      expect(orm.ormReplacementRejected).toBe(true);
      expect(orm.ormTextureRetained).toBe(true);
      // Linear target: R = mix(1,64/255,0.5), G = 128/255*0.8, B = 192/255*0.5.
      const expectedOrm = [159.5, 102.4, 96, 255];
      for (let c = 0; c < 4; c++) expect(Math.abs(orm.ormPixel[c]! - expectedOrm[c]!)).toBeLessThanOrEqual(3);
      expect(orm.ormNoAo[0]).toBe(255);
      expect(orm.ormNoAo.slice(1)).toEqual(orm.ormPixel.slice(1));
      const generated = normals.generated;
      expect(generated.status).toBe('captured');
      expect(generated.modules).toBe(generated.shaders.length);
      expect(generated.modules).toBeGreaterThan(0);
      expect(generated.totalCharacters).toBe(generated.shaders.reduce((sum, shader) => sum + shader.metrics.characters, 0));
      for (const shader of generated.shaders) {
        expect(shader.language).toBe(backend === 'webgpu' ? 'wgsl' : 'glsl');
        expect(shader.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(shader.metrics.characters).toBeGreaterThan(0);
        expect(shader.metrics.lines).toBeGreaterThan(0);
        expect(shader.error).toBeNull();
        expect(shader.messages.some(m => m.type === 'error')).toBe(false);
      }
      expect(generated.shaders.some(s => s.stage.includes('vertex'))).toBe(true);
      expect(generated.shaders.some(s => s.stage.includes('fragment'))).toBe(true);
      expect(generated.shaders.some(s => s.metrics.textureCallSites > 0 && s.metrics.textureDeclarations > 0)).toBe(true);
      expect(generated.shaders.some(s => s.label === 'procedural-noise')).toBe(true);
      const fragmentSize = (label: string) => {
        const shaders = generated.shaders.filter(s => s.label === label && s.stage.includes('fragment'));
        expect(shaders.length).toBeGreaterThan(0);
        return shaders.reduce((sum, shader) => sum + shader.metrics.characters, 0);
      };
      const optimizedSize = fragmentSize('procedural-noise');
      const scalarSize = fragmentSize('procedural-noise-scalar-reference');
      expect(optimizedSize).toBeLessThan(scalarSize);
      await info.attach('shader-noise-optimization', { body: JSON.stringify({ backend, optimizedSize, scalarSize }), contentType: 'application/json' });
      console.log('GPU-02 noise optimization ' + JSON.stringify({ backend, optimizedSize, scalarSize }));
      expect(normals.negative.status).toBe('failed');
      expect(normals.negative.reason).toContain('GPU02_INTENTIONAL_GRAPH_FAILURE');
      expect(errors).toEqual([]);
      await page.goto(`http://127.0.0.1:${address.port}/e2e/fixtures/shader-domain-baselines.html`);
      await page.waitForFunction(() => 'domainShaderWitness' in window);
      const domains = await page.evaluate(async requested => {
        const fixture = window as unknown as { domainShaderWitness(backend: string): Promise<{
          name: string; actual: string; first: number[]; second: number[]; steadyModules: number;
          baseline: { scenario: string; backend: string; context: string; stages: Record<string, { uniqueModules: number; totalCharacters: number }> };
        }[]> };
        return fixture.domainShaderWitness(requested);
      }, backend);
      await info.attach('shader-domain-baselines', { body: JSON.stringify(domains, null, 2), contentType: 'application/json' });
      expect(domains.map(d => d.name)).toEqual(['ocean-low', 'ocean-high', 'sky-0', 'sky-3', 'brash-0', 'fur-skin', 'fur-shells', 'snow-low', 'snow-high', 'foam-pool']);
      for (const domain of domains) {
        expect(domain.actual).toBe(backend);
        expect(domain.steadyModules).toBe(0);
        expect(domain.baseline.backend).toBe(backend);
        expect(domain.baseline.scenario).toBe(domain.name);
        expect(Object.keys(domain.baseline.stages).some(s => s.includes('fragment'))).toBe(true);
        expect(domain.first[3]).toBe(255);
        expect(domain.second[3]).toBe(255);
        expect(Math.max(...domain.first.slice(0, 3))).toBeGreaterThan(3);
      }
      console.log('GPU-02 domain shader baselines ' + JSON.stringify(domains.map(d => d.baseline)));
      // Separate paired cold renderers; preserve the historical domain case inventory.
      const haze = await page.evaluate(async requested => {
        const fixture = window as unknown as { hazeShaderWitness(backend: string): Promise<{
          name: string; actual: string; first: number[]; second: number[]; steadyModules: number;
          generated: { modules: number; totalCharacters: number; shaders: { stage: string; label: string; metrics: { characters: number } }[] };
        }[]> };
        return fixture.hazeShaderWitness(requested);
      }, backend);
      expect(haze.map(h => h.name)).toEqual(['haze-reference', 'haze-shared']);
      for (const h of haze) {
        expect(h.actual).toBe(backend);
        expect(h.steadyModules).toBe(0);
        expect(h.generated.modules).toBeGreaterThan(0);
        expect(h.generated.totalCharacters).toBeGreaterThan(0);
        expect(h.generated.shaders.some(s => s.stage.includes('fragment'))).toBe(true);
        expect(h.first[3]).toBe(255);
        expect(h.second[3]).toBe(255);
        expect(h.first[0]).toBeLessThanOrEqual(1);
        expect(h.first[1]).toBeGreaterThan(100);
        expect(h.first[2]).toBeGreaterThan(h.first[1]!);
        expect(h.second[0]).toBeGreaterThan(h.first[0]!);
      }
      const [reference, shared] = haze;
      for (const phase of ['first', 'second'] as const) {
        for (let channel = 0; channel < 4; channel++) {
          expect(Math.abs(shared![phase][channel]! - reference![phase][channel]!)).toBeLessThanOrEqual(1);
        }
      }
      await info.attach('wg03-haze-consolidation', { body: JSON.stringify(haze, null, 2), contentType: 'application/json' });
      console.log('WG-03 haze consolidation ' + JSON.stringify(haze.map(h => ({ backend: h.actual, name: h.name,
        modules: h.generated.modules, totalCharacters: h.generated.totalCharacters,
        fragmentCharacters: h.generated.shaders.filter(s => s.stage.includes('fragment')).reduce((n, s) => n + s.metrics.characters, 0),
        steadyModules: h.steadyModules }))));
      const mist = await page.evaluate(requested => {
        const fixture = window as unknown as { seaMistWitness(backend: string): Promise<{
          actual: string; first: number[]; second: number[]; steadyModules: number;
        }> };
        return fixture.seaMistWitness(requested);
      }, backend);
      expect(mist.actual).toBe(backend);
      expect(mist.steadyModules).toBe(0);
      expect(mist.first[0]!).toBeGreaterThan(mist.first[1]!);
      expect(mist.first[2]!).toBeLessThanOrEqual(1);
      expect(Math.abs(mist.second[0]! - mist.second[1]!)).toBeLessThanOrEqual(1);
      expect(mist.second[2]!).toBeLessThanOrEqual(1);
      await info.attach('ar07-sea-mist-shader-witness', { body: JSON.stringify(mist), contentType: 'application/json' });
      const solarDisc = await page.evaluate(requested => {
        const fixture = window as unknown as { solarDiscWitness(backend: string): Promise<{
          actual: string; first: number[]; second: number[]; steadyModules: number;
        }> };
        return fixture.solarDiscWitness(requested);
      }, backend);
      expect(solarDisc.actual).toBe(backend);
      expect(solarDisc.steadyModules).toBe(0);
      expect(solarDisc.first[0]!).toBeGreaterThan(solarDisc.first[1]!);
      expect(solarDisc.first[1]!).toBeGreaterThan(solarDisc.first[2]!);
      expect(solarDisc.first[2]!).toBeGreaterThan(0);
      expect(solarDisc.first[3]).toBe(255);
      expect(Math.max(...solarDisc.second.slice(0, 3))).toBeLessThanOrEqual(1);
      expect(solarDisc.second[3]).toBe(255);
      await info.attach('ar07-solar-disc-witness', { body: JSON.stringify(solarDisc), contentType: 'application/json' });
      const cloudSlab = await page.evaluate(requested => {
        const fixture = window as unknown as { cloudSlabWitness(backend: string): Promise<{
          actual: string; first: number[]; second: number[]; steadyModules: number;
        }> };
        return fixture.cloudSlabWitness(requested);
      }, backend);
      expect(cloudSlab.actual).toBe(backend);
      expect(cloudSlab.steadyModules).toBe(0);
      expect(cloudSlab.first[0]!).toBeGreaterThan(10);
      expect(cloudSlab.first[1]!).toBeGreaterThan(10);
      expect(Math.abs(cloudSlab.first[0]! - cloudSlab.first[1]!)).toBeLessThan(12);
      expect(cloudSlab.first[2]!).toBeLessThanOrEqual(1);
      expect(cloudSlab.first[3]).toBe(255);
      expect(Math.max(...cloudSlab.second.slice(0, 3))).toBeLessThanOrEqual(1);
      expect(cloudSlab.second[3]).toBe(255);
      await info.attach('ar07-cloud-slab-witness', { body: JSON.stringify(cloudSlab), contentType: 'application/json' });
      const slabSky = await page.evaluate(requested => {
        const fixture = window as unknown as { overcastSlabSkyWitness(backend: string): Promise<{
          actual: string; first: number[]; second: number[]; steadyModules: number;
        }> };
        return fixture.overcastSlabSkyWitness(requested);
      }, backend);
      expect(slabSky.actual).toBe(backend);
      expect(slabSky.steadyModules).toBe(0);
      expect(slabSky.first[3]).toBe(255);
      expect(slabSky.second[3]).toBe(255);
      expect(slabSky.first.slice(0, 3)).not.toEqual(slabSky.second.slice(0, 3));
      await info.attach('ar07-overcast-sky-witness', { body: JSON.stringify(slabSky), contentType: 'application/json' });
      const shafts = await page.evaluate(requested => {
        const fixture = window as unknown as { crepuscularWitness(backend: string): Promise<{
          actual: string; first: number[]; second: number[]; steadyModules: number;
        }> };
        return fixture.crepuscularWitness(requested);
      }, backend);
      expect(shafts.actual).toBe(backend);
      expect(shafts.steadyModules).toBe(0);
      expect(shafts.first[0]!).toBeGreaterThan(100);
      expect(Math.abs(shafts.first[0]! - shafts.first[1]!)).toBeLessThanOrEqual(2);
      expect(shafts.first[2]!).toBeLessThanOrEqual(1);
      expect(shafts.first[3]).toBe(255);
      expect(Math.max(...shafts.second.slice(0, 3))).toBeLessThanOrEqual(1);
      expect(shafts.second[3]).toBe(255);
      await info.attach('ar07-crepuscular-witness', { body: JSON.stringify(shafts), contentType: 'application/json' });
      const opticalParity = await page.evaluate(async requested => {
        const fixture = window as unknown as { opticsConsolidationWitness(backend: string): Promise<{
          name: string; actual: string; first: number[]; second: number[]; steadyModules: number;
          generated: { modules: number; totalCharacters: number; shaders: { stage: string; metrics: { characters: number } }[] };
        }[]> };
        return fixture.opticsConsolidationWitness(requested);
      }, backend);
      expect(opticalParity.map(h => h.name)).toEqual(['optics-reference', 'optics-shared']);
      for (const h of opticalParity) {
        expect(h.actual).toBe(backend);
        expect(h.steadyModules).toBe(0);
        expect(h.generated.modules).toBeGreaterThan(0);
        expect(h.generated.totalCharacters).toBeGreaterThan(0);
        expect(h.generated.shaders.some(s => s.stage.includes('fragment'))).toBe(true);
        expect(h.first[3]).toBe(255);
        expect(h.second[3]).toBe(255);
        // The negative cosine clamps to grazing reflectance; increasing the
        // cosine reduces Fresnel while increasing the path raises attenuation.
        expect(h.first[0]).toBeGreaterThan(240);
        expect(h.first[0]).toBeGreaterThan(h.first[1]!);
        expect(h.second[0]).toBeLessThan(h.first[0]!);
        expect(h.second[1]).toBeLessThan(h.first[1]!);
        expect(h.second[2]).toBeGreaterThan(h.first[2]!);
      }
      const [oldOptics, sharedOptics] = opticalParity;
      for (const phase of ['first', 'second'] as const) {
        for (let channel = 0; channel < 4; channel++) {
          expect(Math.abs(sharedOptics![phase][channel]! - oldOptics![phase][channel]!)).toBeLessThanOrEqual(1);
        }
      }
      await info.attach('wg03-optics-consolidation', { body: JSON.stringify(opticalParity, null, 2), contentType: 'application/json' });
      console.log('WG-03 optics consolidation ' + JSON.stringify(opticalParity.map(h => ({ backend: h.actual, name: h.name,
        modules: h.generated.modules, totalCharacters: h.generated.totalCharacters,
        fragmentCharacters: h.generated.shaders.filter(s => s.stage.includes('fragment')).reduce((n, s) => n + s.metrics.characters, 0),
        steadyModules: h.steadyModules }))));
      const scattering = await page.evaluate(async requested => {
        const fixture = window as unknown as { scatteringWitness(backend: string): Promise<{
          graph: { actual: string; first: number[]; second: number[]; steadyModules: number;
            generated: { modules: number; totalCharacters: number; shaders: { stage: string }[] } };
          inputs: [number, number][]; cpu: { molecular: number; aerosol: number }[]; legacy: number[][] | null;
        }> };
        return fixture.scatteringWitness(requested);
      }, backend);
      expect(scattering.graph.actual).toBe(backend);
      expect(scattering.graph.steadyModules).toBe(0);
      expect(scattering.graph.generated.modules).toBeGreaterThan(0);
      expect(scattering.graph.generated.totalCharacters).toBeGreaterThan(0);
      expect(scattering.graph.generated.shaders.some(s => s.stage.includes('fragment'))).toBe(true);
      expect(scattering.inputs).toEqual([[-0.2, 1.1], [0.35, 0.2]]);
      expect(scattering.cpu).toHaveLength(2);
      if (backend === 'webgl2') expect(scattering.legacy).toHaveLength(2);
      else expect(scattering.legacy).toBeNull();
      for (let i = 0; i < scattering.inputs.length; i++) {
        const [h, cosine] = scattering.inputs[i]!;
        // Frozen independent pre-consolidation mathematical oracle.
        const mu = Math.max(-1, Math.min(1, cosine));
        const phase = (g: number) => ((1 - g) ** 2 / ((1 - g) ** 2 + 2 * g * (1 - mu))) ** 1.5;
        const molecular = 0.92 + 0.08 * 0.5 * (1 + mu * mu);
        const aerosol = 0.22 * phase(0.45) * Math.exp(-Math.max(0, h) * 4) + 0.35 * phase(0.88);
        expect(scattering.cpu[i]!.molecular).toBeCloseTo(molecular, 12);
        expect(scattering.cpu[i]!.aerosol).toBeCloseTo(aerosol, 12);
        const pixel = i === 0 ? scattering.graph.first : scattering.graph.second;
        const expected = [molecular * 255, aerosol * 255, 0, 255];
        for (let channel = 0; channel < 4; channel++) {
          expect(Math.abs(pixel[channel]! - expected[channel]!)).toBeLessThanOrEqual(2);
          if (scattering.legacy) {
            const legacy = scattering.legacy[i]![channel]!;
            expect(Math.abs(legacy - expected[channel]!)).toBeLessThanOrEqual(2);
            expect(Math.abs(legacy - pixel[channel]!)).toBeLessThanOrEqual(2);
          }
        }
      }
      expect(scattering.graph.first[1]).toBeGreaterThan(scattering.graph.second[1]! + 50);
      await info.attach('wg03-scattering-parity', { body: JSON.stringify(scattering, null, 2), contentType: 'application/json' });
      // AR-04 uses the active fiber angular helper, not the opt-in coat materials.
      await page.goto(`http://127.0.0.1:${address.port}/e2e/fixtures/ar04-fiber-optics.html`);
      await page.waitForFunction(() => 'fiberWitness' in window);
      const fiberInputs = [
        [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 0],
        [0, 0, -1, 1], [1, 0, 0, 0], [0.99, 0, 0, 0],
        [0.6, -0.8, -0.48 + 0.48 * 0.3, 0.4],
        [-0.6, 0.8, -0.48 + 0.48 * 0.3, 0.4],
        [-0.8, 0.6, -0.48 + 0.48 * 0.3, 0.4],
        [0.99999, 0, 0, 0], [0, 0, 1, 0],
      ];
      const fiber = await page.evaluate(async ({ requested, inputs }) => {
        const fixture = window as unknown as { fiberWitness(backend: string, inputs: number[][]): Promise<{
          actual: string; pixels: number[][]; steadyModules: number; coldFragmentCharacters: number;
          generated: { shaders: { error: string | null; messages: { type: string }[]; stage: string }[] };
        }> };
        return fixture.fiberWitness(requested, inputs);
      }, { requested: backend, inputs: fiberInputs });
      await info.attach('ar04-fiber-optics', { body: JSON.stringify({ inputs: fiberInputs, ...fiber }, null, 2), contentType: 'application/json' });
      expect(fiber.actual).toBe(backend);
      expect(fiber.steadyModules).toBe(0);
      expect(fiber.coldFragmentCharacters).toBeGreaterThan(0);
      expect(fiber.generated.shaders.some(s => s.stage.includes('fragment'))).toBe(true);
      expect(fiber.generated.shaders.every(s => !s.error && !s.messages.some(m => m.type === 'error'))).toBe(true);
      expect(fiber.pixels).toHaveLength(fiberInputs.length);
      for (let i = 0; i < fiberInputs.length; i++) {
        const [tl, tv, lv, far] = fiberInputs[i]! as [number, number, number, number];
        // Frozen independent oracle: RGB encodes R-like, TT-like and secondary
        // factors in a linear target, not a photograph or a normalized BSDF.
        const radial = Math.max(0, 1 - tl * tl) * Math.max(0, 1 - tv * tv);
        const x = Math.min(1, radial / 0.05);
        const weight = x * x * (3 - 2 * x) * (1 - 0.75 * far);
        const same = (1 + Math.max(-1, Math.min(1, (lv - tl * tv) / Math.sqrt(Math.max(0.0001, radial))))) / 2;
        const expected = [1 - 0.65 * weight * (1 - same), 1 - 0.55 * weight * same, 1 - 0.35 * weight * (1 - same), 1];
        const pixel = fiber.pixels[i]!;
        expect(pixel).toHaveLength(4);
        for (let c = 0; c < 4; c++) expect(Math.abs(pixel[c]! - expected[c]! * 255)).toBeLessThanOrEqual(2);
      }
      expect(fiber.pixels[0]).toEqual(fiber.pixels.at(-1));
      expect(fiber.pixels[4]).toEqual([255, 255, 255, 255]);
      expect(fiber.pixels[3]![0]).toBeGreaterThan(fiber.pixels[1]![0]!);
      expect(errors).toEqual([]);
    } finally { await server.close(); }
  });
}
