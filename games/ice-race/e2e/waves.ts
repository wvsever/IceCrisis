/** Draws the waves of src/view/swell.ts into numbers and lays them next to those of the rules. Opened by backend.mjs. */
import { FloatType, NearestFilter, NoBlending, RenderTarget, Vector2 } from 'three';
import { NodeMaterial, QuadMesh, WebGPURenderer } from 'three/webgpu';
import { floor, mod, screenCoordinate, uniform, vec4, type float, type vec2 } from 'three/tsl';
import { fallsAt, swell as rules, WAVE, type Fall } from '../src/sim/calving.ts';
import { PACK_ICE } from '../src/sim/pack-ice.ts';
import { seaAt } from '../../../arctic-engine/sim/sea.ts';
import { oceanOf, SEA_TIME } from '../src/view/ocean.ts';
import { FALLS, swell } from '../src/view/swell.ts';

const SIZE = 96;
async function compare(webgl2: boolean) {
  const renderer = new WebGPURenderer({ forceWebGL: webgl2 });
  await renderer.init();
  const target = new RenderTarget(SIZE, SIZE, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  const corner = uniform(new Vector2()), cell = floor(screenCoordinate.xy), p = cell.mul(0.7).add(corner), room = mod(cell.x, 9).mul(0.5);
  const read = async (node: ReturnType<typeof vec4>) => {
    const material = new NodeMaterial(); material.fragmentNode = node; material.blending = NoBlending; material.depthTest = material.depthWrite = false;
    renderer.setRenderTarget(target); new QuadMesh(material).render(renderer); renderer.setRenderTarget(null);
    const out = await renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE) as Float32Array; material.dispose(); return out;
  };
  let points = 0, highest = 0, apart = 0, control = 0, moments = 0;
  const great = [4000, 8000];
  for (const tick of [600, 1111, 2345, 4030, 4120, 4300, 8060, 8200, 9000]) {
    const falls = fallsAt(4242, tick, great), wet = falls.filter((f) => f.t > 0); if (!wet.length) continue;
    moments++;
    FALLS.forEach((f, n) => { const w = wet[n]; if (w) f.set(w.spot.x, w.spot.z, w.t, w.spot.power); else f.set(0, 0, -1, 0); });
    corner.value.set(wet[0]!.spot.x - SIZE * 0.35, wet[0]!.spot.z - SIZE * 0.35);
    // The places come back from the graphics card as well, so it does not matter which row it puts first.
    const at = await read(vec4(p, room, 1)), got = await read(vec4(swell(p as ReturnType<typeof vec2>, room as ReturnType<typeof float>), 1)), late: Fall[] = falls.map((f) => ({ ...f, t: f.t + 0.05 }));
    for (let n = 0; n < at.length; n += 4) {
      const x = at[n]!, z = at[n + 1]!, r = at[n + 2]!;
      // A wave stops at a fixed width; right on that edge rounding decides.
      if (wet.some((f) => Math.abs(Math.abs(Math.hypot(x - f.spot.x, z - f.spot.z) - WAVE.speed * f.t) - WAVE.wide * 2.6) < 0.01)) continue;
      const off = (w: ReturnType<typeof rules>) => Math.max(Math.abs(w.h - got[n]!), Math.abs(w.sx - got[n + 1]!), Math.abs(w.sz - got[n + 2]!));
      const want = rules(falls, x, z, r), d = off(want);
      points++; highest = Math.max(highest, Math.abs(want.h)); apart = d <= apart ? apart : d; control = Math.max(control, off(rules(late, x, z, r)));
      if (Number.isNaN(d)) apart = Infinity;
    }
  }
  // The waves that never stop, over a whole race.
  const sea = PACK_ICE.sea!, ocean = oceanOf(sea);
  for (const t of [0, 7.3, 61.1, 118.6]) {
    SEA_TIME.value = t; moments++;
    const at = await read(vec4(p, room, 1)), got = await read(vec4(ocean(p as ReturnType<typeof vec2>), 1));
    for (let n = 0; n < at.length; n += 4) { const w = seaAt(sea, t, at[n]!, at[n + 1]!), d = Math.max(Math.abs(w.h - got[n]!), Math.abs(w.sx - got[n + 1]!), Math.abs(w.sz - got[n + 2]!)); points++; if (!(d <= apart)) apart = Number.isNaN(d) ? Infinity : d; }
  }
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  target.dispose(); renderer.dispose();
  return { backend, moments, points, highest, apart, control };
}
(window as unknown as { compareWaves: typeof compare }).compareWaves = compare;
