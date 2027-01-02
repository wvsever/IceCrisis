/** Lets the graphics card work out every function of tsl/ at many points, next to plain numbers. Opened by browser.mjs. */
import { Color, DataTexture, FloatType, Matrix3, Matrix4, NearestFilter, NoBlending, PerspectiveCamera, RenderTarget, RGBAFormat, Vector2, Vector3, Vector4, WebGPUCoordinateSystem } from 'three';
import { NodeMaterial, QuadMesh, StorageBufferAttribute, WebGPURenderer, type Node } from 'three/webgpu';
import { float, Fn, instanceIndex, ivec2, screenCoordinate, storage, textureLoad, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { brightness, developed, exposed, filmCurve, filmCurveBack, lightBehind } from '../../tsl/film.ts';
import { filmFinish, linearFinish, skyShareOf } from '../../tsl/finish.ts';
import { airAt, airBetween, forwardScatter, hidden, horizonLight, miePhase, rayleighPhase, skyScatter, throughAir } from '../../tsl/haze.ts';
import { diffuseBounceVisibility } from '../../tsl/indirect.ts';
import { absorptionTransmission, extinctionTransmission, fresnelSchlick, iceTransmission } from '../../tsl/optics.ts';
import { snowResponse } from '../../tsl/snow.ts';
import { shared, sharedList } from '../../tsl/uniforms.ts';
import { makeSea, seaAt } from '../../sim/sea.ts';
import { LongWaves } from '../../water/long-waves.ts';
import { trainsAt } from '../../water/wave-trains.ts';
import { screenReflection } from '../../picture/screen-reflection.ts';
import { cloudSegment, marchCloud } from '../../sky/volume-cloud.ts';
import * as P from './plain.ts';
import { compareReference } from './reference.ts';

const SIZE = 32;
type Vec4 = Node<'vec4'>; type Row = [number, number, number, number];
/** Four numbers from 0 to 1 go in for each point. What comes out may differ from the plain numbers by `off`. */
interface Case { name: string; node: (v: Vec4) => Node<'vec4'>; plain: (v: Row) => number[]; off?: number }
const one = (f: Node<'float'>) => vec4(f, 0, 0, 1), three = (f: Node<'vec3'>) => vec4(f, 1);
const SKY = [0.38, 0.5, 0.64] as P.Three, GLOW = [0.56, 0.32, 0.1] as P.Three, LOST = [0.45, 0.09, 0.06] as P.Three;
const light = (v: Row): P.Three => [v[0] ** 3 * 12, v[1] ** 3 * 12, v[2] ** 3 * 12], lightNode = (v: Vec4) => v.xyz.mul(v.xyz).mul(v.xyz).mul(12);
const surface = (v: Vec4) => ({ light: lightNode(v), skyShare: v.w, opacity: v.w.mul(0.5) });

const SWELL = new LongWaves([[0.075, 0.11, 0.03, 0.9], [0.06, -0.05, 0.16, -0.75], [0.026, 0.27, 0.19, 1.55]]); SWELL.time.value = 61.3; SWELL.much.value = 2.6;
/** What floats is put on the plain height, so the water that is drawn has to have the same. The slopes are laid next to small steps in it. */
const swellOf = (x: number, z: number) => { const h = (a: number, b: number) => SWELL.heightAt(a, b, 61.3), e = 1e-3; return [h(x, z), (h(x + e, z) - h(x - e, z)) / (2 * e), (h(x, z + e) - h(x, z - e)) / (2 * e)]; };

/** The waves that carry boats: those of the rules, and those that are drawn. A sine on the card is only good to about 0.0005, so they may be a millimetre apart. */
const SEA = makeSea([{ long: 38, high: 0.9, way: 0.5 }, { long: 23, high: 0.4, way: 0.9 }, { long: 14, high: 0.2, way: -0.1 }]);

// A ray against an analytic depth field; no beauty-pass colours or real
// geometry are needed to distinguish a crossing from a miss.
const reflectionCamera = new PerspectiveCamera(90, 1, 0.1, 100);
reflectionCamera.coordinateSystem = WebGPUCoordinateSystem;
reflectionCamera.updateProjectionMatrix();
const reflectionProjection = uniform(reflectionCamera.projectionMatrix);
const SSR = { distance: 4, bias: 0.1, thickness: 0.04, steps: 32 };
const reflectionCase = (v: Vec4) => Fn(() => screenReflection(
  vec3(0, 0, -2), vec3(0.6, 0, -0.8), v.x, reflectionProjection,
  () => v.y.lessThan(0.5).select(float(3.97), float(0)), SSR,
))() as unknown as Vec4;

const CASES: Case[] = [
  { name: 'screenReflection hit, sky miss and roughness', node: reflectionCase, plain: (v) => {
    if (v[0] >= 0.8 || v[1] >= 0.5) return [0, 0, 0, 0];
    const travel = (3.97 - 2) / 0.8;
    const t = Math.max(0, Math.min(1, (v[0] - 0.35) / 0.45));
    return [0.5 + 0.5 * 0.6 * travel / 3.97, 0.5, travel, 1 - t * t * (3 - 2 * t)];
  }, off: 0.01 },
  { name: 'trainsAt', node: (v) => three(trainsAt(SEA, float(61.3))(v.xy.mul(200).sub(100))), plain: (v) => { const w = seaAt(SEA, 61.3, v[0] * 200 - 100, v[1] * 200 - 100); return [w.h, w.sx, w.sz]; }, off: 1e-3 },
  { name: 'LongWaves', node: (v) => three(SWELL.at(v.xy.mul(80).sub(40))), plain: (v) => swellOf(v[0] * 80 - 40, v[1] * 80 - 40), off: 1e-4 },
  { name: 'fresnelSchlick', node: (v) => one(fresnelSchlick(v.x.mul(1.4).sub(0.2), v.y.mul(0.2))), plain: (v) => [P.fresnel(v[0] * 1.4 - 0.2, v[1] * 0.2)] },
  { name: 'absorptionTransmission', node: (v) => three(absorptionTransmission(vec3(...LOST), v.x.mul(30).sub(1))), plain: (v) => LOST.map((l) => P.left(l, v[0] * 30 - 1)) },
  { name: 'snowResponse', node: (v) => { const s = snowResponse(v.x.mul(1.4).sub(0.2), v.y.mul(1.4).sub(0.2), v.z.mul(1.4).sub(0.2)); return vec4(s.albedoScale, s.roughness, s.dryAlbedoScale, s.wetAlbedoScale); }, plain: (v) => {
    const clamp = (x: number) => Math.min(1, Math.max(0, x * 1.4 - 0.2));
    const [c, w, f] = [clamp(v[0]), clamp(v[1]), clamp(v[2])];
    const dry = 1 - 0.05 * c!, wet = 1 - 0.35 * w!;
    const rough = P.mix(P.mix(0.92, 0.65, c!), 0.38, w!);
    return [dry * wet, P.mix(rough, 0.24, f! * (1 - w!) * 0.8), dry, wet];
  } },
  { name: 'iceTransmission', node: (v) => three(iceTransmission(v.x.mul(12).sub(1), v.y.mul(0.8).sub(0.1))), plain: (v) => [0.28, 0.05, 0.01].map((k) => P.left(k, v[0] * 12 - 1) * P.left(v[1] * 0.8 - 0.1, v[0] * 12 - 1)) },
  { name: 'extinctionTransmission', node: (v) => one(extinctionTransmission(v.y.mul(0.1), v.x.mul(300))), plain: (v) => [P.left(v[1] * 0.1, v[0] * 300)] },
  { name: 'diffuseBounceVisibility', node: (v) => three(diffuseBounceVisibility(v.w.mul(1.4).sub(0.2), v.xyz.mul(1.4).sub(0.2))), plain: (v) => v.slice(0, 3).map((tone) => P.diffuseBounce(v[3] * 1.4 - 0.2, tone * 1.4 - 0.2)) },
  { name: 'brightness', node: (v) => one(brightness(lightNode(v))), plain: (v) => [P.brightness(light(v))] },
  { name: 'filmCurve', node: (v) => three(filmCurve(lightNode(v))), plain: (v) => light(v).map(P.curve) },
  { name: 'filmCurveBack', node: (v) => three(filmCurveBack(v.xyz.mul(0.95))), plain: (v) => v.slice(0, 3).map((s) => P.curveBack(s * 0.95)), off: 1e-4 },
  { name: 'developed', node: (v) => three(developed(lightNode(v), v.w.add(0.4))), plain: (v) => P.developed(light(v), v[3] + 0.4), off: 1e-4 },
  { name: 'exposed', node: (v) => three(exposed(lightNode(v), v.w.add(0.4))), plain: (v) => P.exposed(light(v), v[3] + 0.4), off: 1e-4 },
  { name: 'lightBehind', node: (v) => three(lightBehind(v.xyz.mul(0.95), v.w.add(0.4))), plain: (v) => P.lightBehind([v[0] * 0.95, v[1] * 0.95, v[2] * 0.95], v[3] + 0.4), off: 1e-4 },
  // Below about 0.003 the curve is cut off, so darker light does not come back.
  { name: 'exposed and back', node: (v) => three(lightBehind(exposed(v.xyz.mul(4).add(0.01), float(0.9)), float(0.9))), plain: (v) => v.slice(0, 3).map((s) => s * 4 + 0.01), off: 1e-3 },
  { name: 'airAt', node: (v) => one(airAt(v.x.mul(200).sub(20), 111)), plain: (v) => [P.airAt(v[0] * 200 - 20, 111)] },
  { name: 'airBetween', node: (v) => one(airBetween(v.x.mul(40).sub(4), v.y.mul(90).sub(4), 11)), plain: (v) => [P.airBetween(v[0] * 40 - 4, v[1] * 90 - 4, 11)], off: 2e-3 },
  { name: 'airBetween across sea level', node: (v) => one(airBetween(v.x.mul(-60), v.y.mul(90), 11)), plain: (v) => [P.airBetween(-v[0] * 60, v[1] * 90, 11)], off: 2e-3 },
  { name: 'airBetween varying scale height', node: (v) => one(airBetween(v.x.mul(-60), v.y.mul(90), v.x.mul(20).add(5))), plain: (v) => [P.airBetween(-v[0] * 60, v[1] * 90, v[0] * 20 + 5)], off: 2e-3 },
  { name: 'airBetween uniform scale height', node: (v) => one(airBetween(v.x.mul(-60), v.y.mul(90), uniform(11))), plain: (v) => [P.airBetween(-v[0] * 60, v[1] * 90, 11)], off: 2e-3 },
  { name: 'airBetween horizontal', node: (v) => one(airBetween(v.x.mul(40).sub(4), v.x.mul(40).sub(4), 11)), plain: (v) => [P.airAt(v[0] * 40 - 4, 11)] },
  { name: 'rayleighPhase', node: (v) => one(rayleighPhase(v.x.mul(2).sub(1)).mul(4 * Math.PI)), plain: (v) => [P.rayleighPhase(v[0] * 2 - 1) * 4 * Math.PI] },
  { name: 'miePhase', node: (v) => one(miePhase(v.x.mul(2).sub(1), v.y.mul(1.6).sub(0.8)).mul(4 * Math.PI)), plain: (v) => [P.miePhase(v[0] * 2 - 1, v[1] * 1.6 - 0.8) * 4 * Math.PI], off: 3e-4 },
  { name: 'cloud march premultiplied and bounded', node: (v) => {
    const cloud = marchCloud(vec3(v.x.mul(3000), 0, v.y.mul(3000)), vec3(0, 1, 0), vec3(0, 1, 0), vec2(0), v.z, vec3(1), vec3(1)).toVar();
    return vec4(cloud.r.sub(cloud.a), cloud.g.sub(cloud.a), cloud.a.sub(cloud.a.clamp(0, 1)), v.x);
  }, plain: (v) => [0, 0, 0, v[0]], off: 2e-4 },
  { name: 'cloud march above layer', node: (v) => {
    const cloud = marchCloud(vec3(0, 1700, 0), vec3(0, 1, 0), vec3(0, 1, 0), vec2(0), v.x, vec3(1), vec3(1)).toVar();
    return vec4(cloud.rgb, cloud.a.add(v.x));
  }, plain: (v) => [0, 0, 0, v[0]], off: 2e-4 },
  { name: 'cloudSegment', node: (v) => one(cloudSegment(v.x, v.y.mul(2000))), plain: (v) => [P.cloudSegment(v[0], v[1] * 2000)] },
  { name: 'hidden', node: (v) => one(hidden(v.x.mul(3).sub(0.1), v.y.mul(2).add(1))), plain: (v) => [P.hidden(v[0] * 3 - 0.1, v[1] * 2 + 1)] },
  { name: 'hidden, as usual', node: (v) => one(hidden(v.x.mul(3).sub(0.1))), plain: (v) => [P.hidden(v[0] * 3 - 0.1)] },
  { name: 'forwardScatter', node: (v) => one(forwardScatter(v.x.mul(2).sub(1), 0.35)), plain: (v) => [P.forwardScatter(v[0] * 2 - 1, 0.35)], off: 1e-4 },
  { name: 'skyScatter', node: (v) => one(skyScatter(v.x.mul(2).sub(1), v.y)), plain: (v) => [P.skyScatter(v[0] * 2 - 1, v[1])], off: 1e-4 },
  { name: 'horizonLight', node: (v) => three(horizonLight(v.x.mul(2).sub(1), vec3(...SKY), vec3(...GLOW))), plain: (v) => P.horizonLight(v[0] * 2 - 1, SKY, GLOW) },
  { name: 'throughAir', node: (v) => { const s = throughAir(surface(v), vec3(...SKY), v.x); return vec4(s.light.xy, s.skyShare, s.opacity); }, plain: (v) => { const l = light(v); return [P.mix(l[0], SKY[0], v[0]), P.mix(l[1], SKY[1], v[0]), v[3] * (1 - v[0]), v[3] * 0.5]; } },
  { name: 'skyShareOf', node: (v) => one(skyShareOf(lightNode(v), v.w)), plain: (v) => [P.skyShare(light(v), v[3])] },
  { name: 'linearFinish', node: (v) => linearFinish(surface(v), false), plain: (v) => [...light(v), v[3] * 0.5] },
  { name: 'filmFinish, alone', node: (v) => filmFinish(float(0.9), false)(surface(v), false), plain: (v) => [...P.developed(light(v), 0.9), v[3] * 0.5], off: 1e-4 },
  { name: 'filmFinish, solid', node: (v) => filmFinish(float(0.9), true)(surface(v), false), plain: (v) => [...P.exposed(light(v), 0.9), 1 - v[3]], off: 1e-4 },
  { name: 'filmFinish, see-through', node: (v) => filmFinish(float(0.9), true)(surface(v), true), plain: (v) => [...P.exposed(light(v), 0.9), v[3] * 0.5], off: 1e-4 },
];

async function compare(webgl2: boolean) {
  const renderer = new WebGPURenderer({ forceWebGL: webgl2 }); await renderer.init();
  const target = new RenderTarget(SIZE, SIZE, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  // The same points every time, with the ends of the range among them.
  const inputs = new Float32Array(SIZE * SIZE * 4); let seed = 7; for (let n = 0; n < inputs.length; n++) { seed = (seed * 16807) % 2147483647; inputs[n] = n < 64 ? Number(((n >> 2) & (1 << n % 4)) > 0) : seed / 2147483647; }
  const points = new DataTexture(inputs, SIZE, SIZE, RGBAFormat, FloatType); points.minFilter = points.magFilter = NearestFilter; points.needsUpdate = true;
  const quad = new QuadMesh(new NodeMaterial()), draw = async (node: Vec4) => {
    const material = new NodeMaterial(); material.fragmentNode = node; material.blending = NoBlending; material.depthTest = material.depthWrite = false;
    quad.material = material; renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(null);
    const out = await renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE) as Float32Array; return { out, material };
  };
  const v = textureLoad(points, ivec2(screenCoordinate.xy)) as unknown as Vec4;
  // The points come back from the graphics card too, so it does not matter which row it puts first.
  const from = await draw(vec4(v)), results: { name: string; apart: number; allowed: number; spread: number }[] = [];
  for (const c of CASES) {
    const { out, material } = await draw(c.node(v)); let apart = 0, low = Infinity, high = -Infinity;
    for (let n = 0; n < out.length; n += 4) c.plain([...from.out.subarray(n, n + 4)] as Row).forEach((want, k) => { const d = P.apart(out[n + k]!, want); if (!(d <= apart)) apart = Number.isNaN(d) ? Infinity : d; low = Math.min(low, want); high = Math.max(high, want); });
    results.push({ name: c.name, apart, allowed: c.off ?? 2e-5, spread: high - low }); material.dispose();
  }

  // Shared values: each kind arrives, and a new value is seen by the next picture and by the next calculation, also within one frame.
  const number = shared(0), whole = shared(3, 'int'), count = shared(4, 'uint'), a = shared(new Vector2()), b = shared(new Vector3()), c = shared(new Color()), d = shared(new Vector4()), m3 = shared(new Matrix3()), m4 = shared(new Matrix4()), list = [new Vector4(), new Vector4()], nodes = sharedList(list);
  const sum = vec4(number.add(float(whole)).add(float(count)), a.x.add(b.y).add(c.z), d.w.add(m3.mul(b).y).add(m4.mul(d).x), nodes.element(1).z), material = new NodeMaterial(); material.fragmentNode = sum; material.blending = NoBlending;
  const cells = new StorageBufferAttribute(new Float32Array(4), 4), count1 = Fn(() => { storage(cells, 'vec4').element(instanceIndex).assign(vec4(number, a.x, 0, 0)); })().compute(1), steps: number[][] = [], wanted: number[][] = [];
  for (const k of [1, 2, 3]) {
    number.value = k; a.value.set(k * 10, 0); b.value.set(0, k * 100, 0); c.value.setRGB(0, 0, k * 1000); d.value.set(k, 0, 0, k * 5); list[1]!.set(0, 0, k * 7, 0);
    quad.material = material; renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(null);
    steps.push([...(await renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1) as Float32Array).slice(0, 4)]); wanted.push([k + 7, k * 1110, k * 106, k * 7]);
    if (!webgl2) { renderer.compute(count1); steps.push([...new Float32Array(await renderer.getArrayBufferAsync(cells)).slice(0, 2)]); wanted.push([k, k * 10]); }
  }
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  const reference = webgl2 ? [] : await compareReference(renderer);
  target.dispose(); points.dispose(); renderer.dispose();
  return { backend, results, steps, wanted, reference };
}
(window as unknown as { compare: typeof compare }).compare = compare;
