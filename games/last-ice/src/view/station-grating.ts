import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, RepeatWrapping, Vector2, type Texture } from 'three';
import { own, Solid, type Skin } from './solid';
import type { Kit } from './station-steel';
import { abs, cameraPosition, ceil, Discard, exp, floor, fwidth, max, min, mix, normalize, select, sign, smoothstep, vec2, vec3, type N } from './tsl';

/** How much of this point a row of bars covers. `p`: across the bars; `go`: how far the sight moves across while it sinks through the bar; x: covered, y: seen from its side. */
const bars = (p: N, go: N, every: number, half: number, w: N): N => {
  const c = p.sub(floor(p.div(every).add(0.5)).mul(every)), lo = min(0, go).toVar(), hi = max(0, go).toVar(), top = smoothstep(half, w.add(half), abs(c)).oneMinus().toVar(), first = ceil(p.add(lo).div(every)).mul(every);
  const side = select(hi.sub(lo).greaterThan(every), 1, smoothstep(w.negate(), w, first.sub(p.add(hi))).oneMinus()).toVar(), far = smoothstep(0.22, 0.6, w.div(every)), wide = abs(go).add(2 * half).toVar(), all = min(1, wide.div(every)).toVar();
  return mix(vec2(max(top, side), side.mul(top.oneMinus())), vec2(all, all.mul(abs(go)).div(wide.add(1e-4))), far).toVar();
};
const GRATING: Skin = ({ color, rough, metal, lean, W }) => {
  const sight = normalize(W.sub(cameraPosition)).toVar(), slide = sight.xz.div(max(0.04, abs(sight.y))).toVar(), w = fwidth(W.xz).toVar(), noise = (at: N) => own('noise', 'texture').sample(at).r, edges = own('edges', 'vec2');
  const a = bars(W.x, slide.x.mul(0.042), 0.055, 0.0042, w.x), b = bars(W.z, slide.y.mul(0.009), 0.11, 0.0045, w.y), n1 = noise(W.xz.mul(0.23)).toVar(), n2 = noise(W.xz.mul(1.3)).toVar(), n3 = noise(W.xz.mul(5.1)).toVar(), edge = exp(min(W.x.sub(edges.x), edges.y.sub(W.x)).div(-0.28));
  // Snow that has packed into the mesh, mostly along the kick plates.
  const filled = smoothstep(0.56, 0.8, n1.mul(0.5).add(n2.mul(0.22)).add(n3.mul(0.2)).add(edge.mul(0.42)).sub(0.05).add(own('snowy', 'float').sub(0.5).mul(0.3))).toVar(), lies = max(filled, smoothstep(0.4, 0.75, n2.mul(0.6).add(n3.mul(0.4))).mul(0.55).mul(a.y.oneMinus())).toVar(), side = a.y.mul(filled.oneMinus()).toVar();
  const cover = max(max(a.x, b.x), filled.mul(n3.mul(0.2).add(0.8))).toVar(); Discard(cover.lessThan(0.02));
  color.rgb.assign(mix(color.rgb.mul(side.mul(0.62).oneMinus()).mul(n2.mul(0.5).add(0.7)), vec3(0.72, 0.78, 0.845).mul(n3.mul(0.12).add(0.9)), lies)); color.a.assign(cover); rough.assign(mix(rough, 0.95, lies)); metal.mulAssign(lies.oneMinus());
  const k = noise(W.xz.mul(1.3).add(0.008)).sub(n2), l = noise(W.xz.mul(1.3).add(vec2(0, 0.012))).sub(n2); lean.assign(vec3(sign(sight.x).mul(side).mul(-0.9).sub(k.mul(3).mul(lies)), 0, l.mul(-3).mul(lies)));
};
/** Steel grating that one can really see through: bars on edge along Z, thin rods across. The shader follows the line of sight down between the bars. From afar it turns into an even veil instead of flicker. */
export function gratingMaterial(noise: Texture, snowy = 0.5, edges: [number, number] = [-1e3, 1e3]): Solid {
  return new Solid({ name: 'grating', color: 0x8b959b, roughness: 0.55, metalness: 0.35, transparent: true }).wear(GRATING, { noise, snowy, edges: new Vector2(...edges) });
}
let holes: Texture | undefined;
/** Lays grating at height `y`, with a shadow of stripes. */
export function grating(kit: Kit, material: Solid, x0: number, x1: number, z0: number, z1: number, y: number) {
  const g = new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), deck = new Mesh(g, material), uv = g.attributes.uv!; deck.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); deck.receiveShadow = true; deck.renderOrder = -1;
  if (!holes) { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#fff'; x.fillRect(0, 0, 13, 32); x.fillRect(0, 0, 32, 7); holes = new CanvasTexture(c); holes.wrapS = holes.wrapT = RepeatWrapping; holes.generateMipmaps = false; }
  // The picture of the holes only cuts the shadow, coarser than the bars so that the shadow map can hold it.
  for (let n = 0; n < uv.count; n++) uv.setXY(n, uv.getX(n) * (x1 - x0) / 0.22, uv.getY(n) * (z1 - z0) / 0.44);
  const veil = new Mesh(g, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, alphaMap: holes, alphaTest: 0.5 })); veil.position.copy(deck.position); veil.castShadow = true;
  kit.stage.scene.add(deck, veil);
}
