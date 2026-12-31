import { BufferGeometry, DoubleSide, Float32BufferAttribute, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, RenderTarget, UnsignedByteType, Vector3, type MeshStandardMaterial, type Object3D, type Texture } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { Step } from './light-screen';
import { word } from './nature-cook';
import { attribute, clamp, dot, float, floor, fract, If, length, Loop, max, mix, smoothstep, sqrt, varying, vec2, vec3, vec4, type N } from './tsl';

/**
 * The hairs of her coat, worked out once on the graphics card: single hairs, locks and clumps that follow the way the model was groomed. It takes the
 * place of the model's own relief and holds that too, so it costs nothing extra to draw. RGB: relief, A: how high a hair lies, dark between the locks.
 */
export const COAT: { map: Texture | null } = { map: null };
const SIZE = 2048;

/** Lays the coat out flat: for each place in the picture the way its hairs lie there, as a step in the picture per metre, how many metres the picture is wide there, and how hairy it is. */
function flatten(g: BufferGeometry): { flat: BufferGeometry; wide: number } | undefined {
  const { position: P, normal: M, uv, uv1, uv2 } = g.attributes; if (!P || !M || !uv || !uv1 || !uv2 || !g.index) return undefined;
  const at: number[] = [], lie: number[] = [], p = [0, 1, 2].map(() => new Vector3()), [e, f, u, v, n, w] = Array.from({ length: 6 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3]; let sum = 0, all = 0;
  for (let t = 0; t < g.index.count; t += 3) {
    const k = [0, 1, 2].map((c) => g.index!.getX(t + c)) as [number, number, number], [a, b, c] = k; k.forEach((q, i) => p[i]!.fromBufferAttribute(P, q));
    const x1 = uv.getX(b) - uv.getX(a), y1 = uv.getY(b) - uv.getY(a), x2 = uv.getX(c) - uv.getX(a), y2 = uv.getY(c) - uv.getY(a), d = x1 * y2 - x2 * y1; if (Math.abs(d) < 1e-12) continue;
    e.subVectors(p[1]!, p[0]!); f.subVectors(p[2]!, p[0]!); u.copy(e).multiplyScalar(y2).addScaledVector(f, -y1).divideScalar(d); v.copy(f).multiplyScalar(x1).addScaledVector(e, -x2).divideScalar(d);
    const uu = u.dot(u), vv = v.dot(v), cross = u.dot(v), det = uu * vv - cross * cross, metres = Math.sqrt(Math.sqrt(Math.max(det, 0))); if (det < 1e-14) continue;
    sum += metres * Math.abs(d); all += Math.abs(d);
    for (const q of k) {
      n.fromBufferAttribute(M, q); w.set(uv1.getX(q), uv1.getY(q), uv2.getX(q)); w.addScaledVector(n, -w.dot(n)); const long = w.length(); if (long > 0) w.divideScalar(long);
      const wu = w.dot(u), wv = w.dot(v); at.push(uv.getX(q), uv.getY(q), 0); lie.push((wu * vv - wv * cross) / det, (wv * uu - wu * cross) / det, metres, Math.min(1, long / 0.006));
    }
  }
  const flat = new BufferGeometry(); flat.setAttribute('position', new Float32BufferAttribute(at, 3)); flat.setAttribute('lie', new Float32BufferAttribute(lie, 4)); return { flat, wide: sum / all };
}

const hash = word('coatHash', 'float', '2', (p) => { const q = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar(); q.addAssign(dot(q, q.yzx.add(33.33))); return fract(q.x.add(q.y).mul(q.z)); });
const cloud = word('coatCloud', 'float', '2', (p) => { const i = floor(p).toVar(), f = fract(p).toVar(); f.mulAssign(f.mul(float(3).sub(f.mul(2)))); return mix(mix(hash(i), hash(i.add(vec2(1, 0))), f.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(1)), f.x), f.y); });

/** Works the coat out; it stays for the next level. */
export function cookCoat(renderer: WebGPURenderer, model: Object3D) {
  if (COAT.map) return;
  let mesh: Mesh | undefined; model.traverse((o) => { if (o instanceof Mesh && (o.material as MeshStandardMaterial).name === 'bear-coat') mesh = o; });
  const own = (mesh?.material as MeshStandardMaterial | undefined)?.normalMap, laid = mesh && flatten(mesh.geometry); if (!own || !laid) return;
  const { flat, wide } = laid, before = renderer.getRenderTarget(), half = () => new RenderTarget(SIZE, SIZE, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  const ways = half(), high = half(), out = new RenderTarget(SIZE, SIZE, { type: UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8 });
  const lie = varying(attribute('lie', 'vec4')), at = attribute('position', 'vec3'), sheet = new Mesh(flat, Object.assign(new NodeMaterial(), { side: DoubleSide, depthTest: false, depthWrite: false, fog: false, lights: false, vertexNode: vec4(at.x.mul(2).sub(1), at.y.mul(-2).add(1), 0, 1), fragmentNode: lie })); sheet.frustumCulled = false;
  const alpha = renderer.getClearAlpha(); renderer.setClearAlpha(0); renderer.setRenderTarget(ways); renderer.render(sheet, new OrthographicCamera()); renderer.setClearAlpha(alpha);
  // Every hair is noise that has been drawn out along the way it lies. Three sizes: hairs, locks of a few centimetres, and clumps.
  const comb = new Step({ ways: ways.texture }, ({ ways: from }, uv) => {
    const here = from.sample(uv).level(0).toVar(), h = vec4(0.5, 0.5, 0.5, 0).toVar();
    If(here.w.greaterThan(0.02), () => {
      /** Follows the hair both ways in steps of so many metres; `sizes` are the widths in metres of what is drawn out. */
      const along = (steps: number, metres: number, sizes: number[]) => {
        const sum = sizes.map(() => float(0).toVar()), all = float(0).toVar();
        for (const side of [-1, 1]) {
          const p = uv.toVar(); let start = side < 0 ? 0 : 1;
          Loop({ start, end: steps, type: 'int', name: side < 0 ? 'i' : 'j' }, ({ i, j }: N) => {
            const k = float(i ?? j).div(steps), l = from.sample(p).level(0).toVar(), w = k.mul(k).oneMinus().mul(clamp(l.w.mul(50), 0, 1)).toVar(), q = p.mul(wide).toVar();
            sizes.forEach((s, n) => sum[n]!.addAssign(cloud(q.div(s).add(n * 37 + 11)).mul(w))); all.addAssign(w); p.addAssign(l.xy.mul(side * metres));
          });
        }
        return sum.map((s) => s.div(max(all, 1e-3)));
      };
      const [hair] = along(14, 0.0016, [0.0017]), [lock] = along(14, 0.0026, [0.0052]), [clump] = along(12, 0.0045, [0.019]);
      h.assign(vec4(clamp(hair!.sub(0.5).mul(2.6).add(0.5), 0, 1), smoothstep(0.24, 0.76, lock!), smoothstep(0.22, 0.78, clump!), here.w));
    });
    return h;
  });
  comb.draw(renderer, high);
  const press = new Step({ from: high.texture, ways: ways.texture, own }, ({ from, ways: way, own: relief }, uv) => {
    const e = 1 / SIZE, tall = (p: N) => { const s = from.sample(p).level(0).toVar(); return s.x.mul(0.0008).add(s.y.mul(0.0013)).add(s.z.mul(0.0022)).mul(s.w); }, m = max(way.sample(uv).level(0).z, 0.2).toVar(), here = from.sample(uv).level(0).toVar();
    const g = vec2(tall(uv.add(vec2(e, 0))).sub(tall(uv.sub(vec2(e, 0)))), tall(uv.add(vec2(0, e))).sub(tall(uv.sub(vec2(0, e))))).div(m.mul(2 * e)).toVar(); g.divAssign(sqrt(length(g).mul(0.9).add(1)));
    const n = relief.sample(uv).level(0).xyz.mul(2).sub(1).toVar(), lean = n.xy.div(max(n.z, 0.2)).add(vec2(g.x.negate(), g.y)).toVar(), out = vec3(lean, 1).div(sqrt(dot(lean, lean).add(1)));
    // Between the locks one looks deep into the coat.
    return vec4(out.mul(0.5).add(0.5), mix(0.6, here.x.mul(0.42).add(here.y.mul(0.36)).add(here.z.mul(0.22)), here.w));
  });
  press.draw(renderer, out); renderer.setRenderTarget(before); COAT.map = out.texture; COAT.map.channel = own.channel;
  for (const t of [ways, high]) t.dispose(); comb.dispose(); press.dispose(); flat.dispose(); (sheet.material as NodeMaterial).dispose();
}
