import { StorageBufferAttribute, type Node } from 'three/webgpu';
import { Fn, float, fract, instanceIndex, mix, storage, uint, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { NativeCompute } from '../gpu/compute/native-compute.ts';
import { blendOceanCoefficients, createOceanSpectrum, DEFAULT_SPECTRAL_BAND, OCEAN_BANDS, SPECTRAL_GRID as N, validateOceanWind, type OceanWind, type SeaState, type SpectralBand } from './ocean-spectrum.ts';

const COUNT = N*N, BITS = Math.log2(N);
type Uint = Node<'uint'>;

/** Two-dimensional radix-2 DIT FFT with Three-owned buffers. Same spectrum
 * as the qualified WGSL oracle; separate GPU passes for every butterfly stage.
 * Never access the renderer's private native buffer handles. */
export const SPECTRAL_TSL_STORAGE_BYTES = COUNT*(16+8+8+16)+(N/2)*8;
// AR-01 registerTsl currently requires >=4 bytes per registration. Account
// shared allocations once and reserve a 4-byte bookkeeping allowance for
// each of the nine other butterfly stages; this is not physical VRAM.
export const SPECTRAL_TSL_RESERVED_BYTES = SPECTRAL_TSL_STORAGE_BYTES + (2*BITS-1)*4;
export const SPECTRAL_TSL_DISPATCHES = 2*BITS+2;

export const SPECTRAL_DYNAMIC_RESERVED_BYTES = SPECTRAL_TSL_RESERVED_BYTES + COUNT * 16;
export const SPECTRAL_BANDS_RESERVED_BYTES = OCEAN_BANDS.length * SPECTRAL_DYNAMIC_RESERVED_BYTES;

export function createTslSpectralOcean(compute: NativeCompute, id: string, seed: number, state: SeaState | OceanWind,
  options: { band?: SpectralBand; dynamicWind?: boolean } = {}) {
  const band = options.band ?? DEFAULT_SPECTRAL_BAND, dynamic = options.dynamicWind === true;
  const patchMetres = band.patchMetres;
  const coefficientBytes = COUNT * 16 * (dynamic ? 2 : 1);
  const reserved = dynamic ? SPECTRAL_DYNAMIC_RESERVED_BYTES : SPECTRAL_TSL_RESERVED_BYTES;
  const limits = compute.capabilities, budget = compute.snapshot();
  if (!id || limits.maxStorageBufferBindingSize < coefficientBytes || limits.maxComputeWorkgroupSizeX < 64 ||
      limits.maxComputeInvocationsPerWorkgroup < 64 || limits.maxComputeWorkgroupsPerDimension < Math.ceil(COUNT/64) ||
      budget.limit-budget.reservedBytes < reserved)
    throw new RangeError('Spectral ocean exceeds admitted compute capacity');

  let from = createOceanSpectrum(seed, state, band), to = from;
  const packed = new Float32Array(coefficientBytes / 4);
  packed.set(from);
  if (dynamic) packed.set(to, COUNT * 4);
  const coefficients = new StorageBufferAttribute(packed,4);
  const blend = uniform(0);
  let transitionStart = 0, transitionDuration = 0;
  const blendAt = (seconds: number) => transitionDuration === 0 ? 1 :
    Math.max(0, Math.min(1, (seconds - transitionStart) / transitionDuration));
  const a = new StorageBufferAttribute(new Float32Array(COUNT*2),2);
  const b = new StorageBufferAttribute(new Float32Array(COUNT*2),2);
  const attribute = new StorageBufferAttribute(new Float32Array(COUNT*4),4);
  const roots = new Float32Array(N);
  for(let k=0;k<N/2;k++) {
    const q=Math.min(k,N/2-k), angle=2*Math.PI*q/N;
    roots[2*k]=q===N/4?0:(k>N/4?-1:1)*Math.cos(angle);
    roots[2*k+1]=q===0?0:Math.sin(angle);
  }
  const rootAttribute = new StorageBufferAttribute(roots,2);
  const modes = storage(coefficients,'vec4').toReadOnly();
  const twiddles = storage(rootAttribute,'vec2').toReadOnly();
  const aRead = storage(a,'vec2').toReadOnly(), bRead = storage(b,'vec2').toReadOnly();
  const aWrite = storage(a,'vec2'), bWrite = storage(b,'vec2');
  const output = storage(attribute,'vec4'), read = storage(attribute,'vec4').toReadOnly();
  const time = uniform(0);
  const ids: string[] = [];
  const register = (name: string, node: Parameters<NativeCompute['registerTsl']>[1], bytes: number) => {
    const key=id+'-'+name;
    compute.registerTsl(key,node,bytes);
    ids.push(key);
  };
  const index = (x: Uint,z: Uint) => z.mul(uint(N)).add(x);
  const reverse = (v: Uint) => {
    let r: Uint = uint(0);
    for(let i=0;i<BITS;i++) r = uint(r.mul(uint(2)).add(v.div(uint(2**i)).mod(uint(2))));
    return r;
  };
  const evolve = Fn(() => {
    const x = reverse(uint(instanceIndex.mod(uint(N))));
    const z = reverse(uint(instanceIndex.div(uint(N))));
    const mode = (i: Uint) => dynamic ? mix(modes.element(i), modes.element(uint(i.add(uint(COUNT)))), blend) : modes.element(i);
    const current = mode(index(x,z)).toVar();
    const opposite = mode(index(uint(N).sub(x).mod(uint(N)),uint(N).sub(z).mod(uint(N)))).toVar();
    const angle = current.z.mul(time).toVar(), c=angle.cos(), s=angle.sin();
    aWrite.element(instanceIndex).assign(vec2(
      current.x.add(opposite.x).mul(c).add(current.y.add(opposite.y).mul(s)),
      current.y.sub(opposite.y).mul(c).add(opposite.x.sub(current.x).mul(s))
    ));
  })().compute(COUNT,[64]);
  register('evolve',evolve,coefficientBytes+COUNT*8);

  // Both axes start bit-reversed from the evolve pass. Row stages do not
  // change Z ordering; column stages therefore need no second permutation.
  let stageNumber=0;
  for(const axis of ['row','column'] as const) for(let span=2;span<=N;span*=2) {
    const input=stageNumber%2===0?aRead:bRead, dest=stageNumber%2===0?bWrite:aWrite;
    const half=span/2, step=N/span;
    const kernel=Fn(() => {
      const x=uint(instanceIndex.mod(uint(N))), z=uint(instanceIndex.div(uint(N)));
      const coordinate=axis==='row'?x:z;
      const offset=uint(coordinate.mod(uint(half)));
      const first=uint(coordinate.div(uint(span)).mul(uint(span)).add(offset));
      const address=(i: Uint)=>axis==='row'?index(i,z):index(x,i);
      const even=input.element(address(first)).toVar();
      const odd=input.element(address(uint(first.add(uint(half))))).toVar();
      const root=twiddles.element(offset.mul(uint(step))).toVar();
      const product=vec2(odd.x.mul(root.x).sub(odd.y.mul(root.y)),odd.x.mul(root.y).add(odd.y.mul(root.x)));
      const sign=coordinate.mod(uint(span)).lessThan(uint(half)).select(float(1),float(-1));
      // Scaling at each stage is equivalent to division by N per axis.
      dest.element(instanceIndex).assign(even.add(product.mul(sign)).mul(0.5));
    })().compute(COUNT,[64]);
    register(axis+'-'+span,kernel,stageNumber===0?COUNT*8+roots.byteLength:4);
    stageNumber++;
  }
  // An even number of butterfly stages leaves the natural-order field in A.
  const surface=Fn(() => {
    const x=uint(instanceIndex.mod(uint(N))), z=uint(instanceIndex.div(uint(N)));
    const at=(i: Uint,j: Uint)=>aRead.element(index(uint(i.mod(uint(N))),uint(j.mod(uint(N))))).x;
    const dx=at(uint(x.add(1)),z).sub(at(uint(x.add(N-1)),z)).mul(N/(2*patchMetres));
    const dz=at(x,uint(z.add(1))).sub(at(x,uint(z.add(N-1)))).mul(N/(2*patchMetres));
    output.element(instanceIndex).assign(vec4(vec3(dx.negate(),1,dz.negate()).normalize(),aRead.element(instanceIndex).x));
  })().compute(COUNT,[64]);
  register('surface',surface,COUNT*16);
  let lastTime: number|undefined;
  return {
    attribute, fieldAttribute:a, state, patchMetres,
    /** Update persistent coefficients only on a weather event, never per frame.
     * A retarget during a transition starts from the currently blended field.
     * Callers replay weather events in chronological order after reconstruction. */
    setWind(wind: OceanWind, seconds: number, duration = 4) {
      if (!dynamic) throw new Error('Dynamic spectral wind not enabled');
      if (!Number.isFinite(seconds) || seconds < transitionStart || !Number.isFinite(duration) || duration < 0)
        throw new RangeError('Invalid spectral transition');
      const next = createOceanSpectrum(seed, validateOceanWind(wind), band);
      from = blendOceanCoefficients(from, to, blendAt(seconds));
      to = next;
      packed.set(from); packed.set(to, COUNT * 4);
      coefficients.needsUpdate = true;
      transitionStart = seconds; transitionDuration = duration;
      lastTime = undefined;
    },
    /** Explicit caller-owned time. Repeated paused frames need no dispatch. */
    prepare(seconds: number) {
      const t=Math.fround(seconds);
      if(!Number.isFinite(t)||t<0) throw new RangeError('Invalid spectral time');
      if(lastTime===t) return;
      lastTime=undefined; // a partial submission must never look like a completed frame
      time.value=t;
      blend.value=blendAt(t);
      for(const key of ids) compute.submitTsl(key);
      lastTime=t;
    },
    /** Periodic bilinear storage sampling. Negative world positions wrap
     * via fract, and signed normals are renormalized after interpolation. */
    sample(point: Node<'vec2'>) {
      const grid=fract(point.div(patchMetres)).mul(N).toVar();
      const base=grid.floor().toVar(), f=fract(grid).toVar();
      const x=uint(uint(base.x).mod(uint(N))),z=uint(uint(base.y).mod(uint(N))), x1=uint(x.add(1).mod(uint(N))),z1=uint(z.add(1).mod(uint(N)));
      const value=mix(mix(read.element(index(x,z)),read.element(index(x1,z)),f.x),
        mix(read.element(index(x,z1)),read.element(index(x1,z1)),f.x),f.y).toVar();
      return vec4(value.xyz.normalize(),value.w);
    },
  };
}

export type TslSpectralOcean = ReturnType<typeof createTslSpectralOcean>;

/** Two non-overlapping, independently periodic bands with a shared crest budget.
 * The caller chooses weather explicitly; the original single-band fixture is unchanged. */
export function createTslSpectralBands(compute: NativeCompute, id: string, seed: number, wind: OceanWind) {
  const profile = validateOceanWind(wind), budget = compute.snapshot();
  if (budget.limit - budget.reservedBytes < SPECTRAL_BANDS_RESERVED_BYTES)
    throw new RangeError('Spectral bands exceed admitted compute capacity');
  const fields = OCEAN_BANDS.map((band, i) => createTslSpectralOcean(compute, id+'-'+i,
    (seed ^ Math.imul(i, 0x9e3779b9)) >>> 0, { ...profile, crestBound: profile.crestBound * band.share },
    { band, dynamicWind: true }));
  return {
    prepare(seconds: number) { for (const field of fields) field.prepare(seconds); },
    /** Fixed-tick foam input needs only the short band, not the long field. */
    prepareBreaking(seconds: number) { fields[1]!.prepare(seconds); },
    sampleBreaking(point: Node<'vec2'>) { return fields[1]!.sample(point); },
    setWind(wind: OceanWind, seconds: number, duration = 4) {
      const profile = validateOceanWind(wind);
      fields.forEach((field, i) => field.setWind({ ...profile, crestBound: profile.crestBound * OCEAN_BANDS[i]!.share }, seconds, duration));
    },
    sampleSlopes(point: Node<'vec2'>) {
      const slope = (field: TslSpectralOcean) => {
        const sample = field.sample(point).toVar();
        return sample.xz.negate().div(sample.y.max(0.0001));
      };
      return { long: slope(fields[0]!), short: slope(fields[1]!) };
    },
  };
}
export type TslSpectralBands = ReturnType<typeof createTslSpectralBands>;
