import { SPECTRAL_GRID, SPECTRAL_PATCH_METRES } from '../../../../../arctic-engine/water/ocean-spectrum.ts';

// Experimental 32x32 inverse FFT. One invocation owns one complete line in
// private storage. This bounded serial-per-line implementation is a correctness
// prototype, not a bandwidth-optimized Stockham FFT or a rendering integration.
const N = SPECTRAL_GRID;
const BITS = Math.log2(N);
// Fixed-grid roots of unity: calculate once in CPU double precision and round
// to f32, rather than evaluating approximate backend trig in each butterfly.
// Cardinal roots are exact; mirrored roots share identical magnitudes.
const inverseRoots = Array.from({ length: N / 2 }, (_, k) => {
  const q = Math.min(k, N / 2 - k);
  const angle = 2 * Math.PI * q / N;
  const re = q === N / 4 ? 0 : (k > N / 4 ? -1 : 1) * Math.cos(angle);
  const im = q === 0 ? 0 : Math.sin(angle);
  return `vec2f(${Math.fround(re).toPrecision(10)}, ${Math.fround(im).toPrecision(10)})`;
}).join(',\n  ');

export const OCEAN_EVOLVE_WGSL = /* wgsl */ `
@group(0) @binding(0) var<storage, read> modes: array<vec4f>;
@group(0) @binding(1) var<uniform> clock: vec4f;
@group(0) @binding(2) var<storage, read_write> output: array<vec2f>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  if (index >= ${N*N}u) { return; }
  let x = index % ${N}u;
  let z = index / ${N}u;
  let opposite = ((${N}u - z) % ${N}u) * ${N}u + ((${N}u - x) % ${N}u);
  let a = modes[index];
  let b = modes[opposite];
  let theta = a.z * clock.x;
  let c = cos(theta);
  let s = sin(theta);
  output[index] = vec2f((a.x+b.x)*c+(a.y+b.y)*s, (a.y-b.y)*c+(b.x-a.x)*s);
}`;

export function oceanInverseFftWgsl(axis: 'row' | 'column'): string {
  const address = axis === 'row' ? `line * ${N}u + index` : `index * ${N}u + line`;
  return /* wgsl */ `
@group(0) @binding(0) var<storage, read> source: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> output: array<vec2f>;
const inverseRoots = array<vec2f, ${N / 2}>(
  ${inverseRoots}
);
fn address(line: u32, index: u32) -> u32 { return ${address}; }
@compute @workgroup_size(32)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let line = id.x;
  if (line >= ${N}u) { return; }
  var values: array<vec2f, ${N}>;
  for (var i = 0u; i < ${N}u; i++) {
    values[i] = source[address(line, reverseBits(i) >> ${32-BITS}u)];
  }
  for (var span = 2u; span <= ${N}u; span *= 2u) {
    let halfSpan = span / 2u;
    for (var start = 0u; start < ${N}u; start += span) {
      for (var j = 0u; j < halfSpan; j++) {
        let twiddle = inverseRoots[j * (${N}u / span)];
        let even = values[start+j];
        let odd = values[start+j+halfSpan];
        let product = vec2f(odd.x*twiddle.x-odd.y*twiddle.y, odd.x*twiddle.y+odd.y*twiddle.x);
        values[start+j] = even + product;
        values[start+j+halfSpan] = even - product;
      }
    }
  }
  for (var i = 0u; i < ${N}u; i++) {
    output[address(line, i)] = values[i] / f32(${N}u);
  }
}`;
}


/**
 * Generate a periodic, world-oriented packed surface map from the real inverse
 * FFT field. Each texel stores (normal.x, normal.y, normal.z, heightMetres).
 * The normal is the central-difference normal of the sampled height field,
 * not the exact derivative of the continuous Fourier reconstruction.
 * X and Z match the game's horizontal world axes; Y is up.
 */
export const OCEAN_SURFACE_MAP_WGSL = /* wgsl */ `
@group(0) @binding(0) var<storage, read> field: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> surface: array<vec4f>;
fn heightAt(x: u32, z: u32) -> f32 {
  return field[(z % ${N}u) * ${N}u + (x % ${N}u)].x;
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  if (index >= ${N*N}u) { return; }
  let x = index % ${N}u;
  let z = index / ${N}u;
  let inverseTwoStep = ${N/(2*SPECTRAL_PATCH_METRES)}f;
  let dx = (heightAt(x+1u,z)-heightAt(x+${N-1}u,z))*inverseTwoStep;
  let dz = (heightAt(x,z+1u)-heightAt(x,z+${N-1}u))*inverseTwoStep;
  surface[index] = vec4f(normalize(vec3f(-dx,1.0,-dz)),field[index].x);
}`;
