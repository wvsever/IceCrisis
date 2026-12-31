/** The body of a bear with fewer triangles, for as far away as its surface is off by less than a point of the picture. Its shadow uses the same form. */
import { SkinnedMesh, Sphere, type BufferGeometry } from 'three';
import { lighter } from './lighter.ts';

/** How far the surface of each form is off, as a part of the size of the thing. */
const COARSE = [0.002, 0.005, 0.014] as const;
/** How many points of the picture a metre covers from one metre away; `comb` keeps it up to date. */
export const SIGHT = { sharp: 1000 };
const made = new WeakMap<BufferGeometry, Promise<BufferGeometry[]>>();
const formsOf = (g: BufferGeometry) => { let p = made.get(g); if (!p) made.set(g, p = Promise.all(COARSE.map((e) => lighter(g, e)))); return p; };

/** Which form of something `size` metres wide is used at this distance; 0 is the full one. `points`: above 1 the forms change nearer by, below 1 later. */
export function formAt(far: number, size: number, sharp: number, points = 1) { let k = 0; while (k < COARSE.length && far * points > COARSE[k]! * size * sharp) k++; return k; }

export class Forms {
  private readonly parts: { size: number; forms: SkinnedMesh[] }[] = []; private gone = false; private far = 0; private readonly points: number;
  /** `scale`: how much larger than its model a bear is drawn. Without fur over it the light on its skin tells more, so then the forms wait until they are off by half a point. */
  constructor(skins: readonly SkinnedMesh[], scale: number, furry: boolean) {
    this.points = furry ? 1 : 0.5;
    for (const skin of skins) void formsOf(skin.geometry).then((all) => {
      if (this.gone || all.includes(skin.geometry)) return;
      const g = skin.geometry; g.computeBoundingBox(); const { min, max } = g.boundingBox!, size = Math.max(max.x - min.x, max.y - min.y, max.z - min.z) * scale;
      // They come after the boat was told to give way (`yielding`), and have to fade with the rest of it.
      const forms = [skin, ...all.map((f) => { const o = new SkinnedMesh(f, skin.material); o.name = skin.name; o.userData.there = skin.userData.there; o.bind(skin.skeleton, skin.bindMatrix); o.boundingSphere = skin.boundingSphere ?? new Sphere(); o.frustumCulled = skin.frustumCulled; o.castShadow = skin.castShadow; o.receiveShadow = skin.receiveShadow; o.visible = false; skin.parent!.add(o); return o; })];
      this.parts.push({ size, forms }); this.seen(this.far);
    });
  }
  /** `far`: metres from the eye to the bear. What would cover less than four points, as its eyes far away, is left out. */
  seen(far: number) { this.far = far; for (const { size, forms } of this.parts) { const k = size * SIGHT.sharp < 4 * far ? -1 : formAt(Math.max(0, far - 1), size, SIGHT.sharp, this.points); forms.forEach((o, n) => { o.visible = n === k; }); } }
  dispose() { this.gone = true; }
}
