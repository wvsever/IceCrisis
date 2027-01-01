/** DEV reference geometry: flat world-space triangles, no gameplay ownership. */
export type RGB = readonly [number, number, number];
export interface ReferenceMaterial {
  /** Optional opaque GGX parameters. Omit both for the original Lambertian model. */
  roughness?: number; metallic?: number;
}
export interface ReferenceTriangle extends ReferenceMaterial {
  a: RGB; b: RGB; c: RGB;
  albedo: RGB; emission: RGB;
}
const axes = [0, 1, 2] as const;
const MAX_TRIANGLES = 1_000_000;
export interface ReferenceBVH {
  /** Three vec4s per node: min.xyz, max.xyz, first/count/escape. */
  nodes: Float32Array<ArrayBuffer>;
  /** Five vec4s per triangle: a.w = roughness, b.w = metallic, c.w = GGX enabled;
   * remaining xyz fields unchanged. */
  triangles: Float32Array<ArrayBuffer>;
  nodeCount: number;
  triangleCount: number;
}
function checked(v: RGB, kind: 'position' | 'albedo' | 'emission'): RGB {
  if (v.length !== 3 || v.some(n => !Number.isFinite(n) || !Number.isFinite(Math.fround(n))
    || (kind !== 'position' && (n < 0 || (kind === 'albedo' && n > 1)))))
    throw new RangeError('Invalid reference ' + kind);
  return [Math.fround(v[0]), Math.fround(v[1]), Math.fround(v[2])];
}
/** Deterministic median split, preorder escape links for stackless GPU traversal.
 * Node indices are exact float32 integers under the explicit triangle cap. */
export function buildReferenceBVH(input: readonly ReferenceTriangle[]): ReferenceBVH {
  if (!input.length || input.length > MAX_TRIANGLES) throw new RangeError('Reference triangle budget');
  const items = input.map(t => {
    const ggx=t.roughness!==undefined||t.metallic!==undefined;
    const roughness=t.roughness??0.5, metallic=t.metallic??0;
    if (![roughness,metallic].every(n=>Number.isFinite(n)&&n>=0&&n<=1))
      throw new RangeError('Invalid reference GGX material');
    const a=checked(t.a,'position'), b=checked(t.b,'position'), c=checked(t.c,'position');
    return { a,b,c, ggx, roughness:Math.max(0.045,roughness), metallic, albedo:checked(t.albedo,'albedo'), emission:checked(t.emission,'emission'),
      center: axes.map(k => (a[k]+b[k]+c[k])/3) };
  });
  const nodes: number[] = [], triangles: number[] = [];
  function visit(list: typeof items): void {
    const index=nodes.length/12;
    const lo=axes.map(k=>list[0]!.a[k]);
    const hi=[...lo];
    for (const t of list) for (const k of axes) {
      lo[k]=Math.min(lo[k]!,t.a[k],t.b[k],t.c[k]);
      hi[k]=Math.max(hi[k]!,t.a[k],t.b[k],t.c[k]);
    }
    nodes.push(...lo,0,...hi,0,0,0,0,0);
    if (list.length<=4) {
      nodes[index*12+8]=triangles.length/20;
      nodes[index*12+9]=list.length;
      for (const t of list) triangles.push(...t.a,t.ggx?t.roughness:0,
        ...t.b,t.ggx?t.metallic:0,...t.c,Number(t.ggx),...t.albedo,0,...t.emission,0);
    } else {
      const extent=axes.map(k=>hi[k]!-lo[k]!);
      const axis=axes.reduce((a,b)=>extent[a]!>=extent[b]!?a:b);
      list.sort((a,b)=>a.center[axis]!-b.center[axis]!);
      const mid=Math.floor(list.length/2);
      visit(list.slice(0,mid)); visit(list.slice(mid));
    }
    nodes[index*12+10]=nodes.length/12;
  }
  visit(items);
  return {nodes:new Float32Array(nodes), triangles:new Float32Array(triangles),
    nodeCount:nodes.length/12, triangleCount:input.length};
}
