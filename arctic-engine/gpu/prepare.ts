import { Mesh, Sprite, Texture, type Camera, type Material, type Object3D, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

import { breathe } from './breathe.ts';

/**
 * Gets things ready to be drawn without holding up the page: pictures go to the graphics card one by one, and then it
 * builds its programs in the background. `scene` has the light in which the things will stand.
 */
export async function prepare(renderer: WebGPURenderer, things: Object3D, camera: Camera, scene: Scene) {
  const pictures = new Set<Texture>(), materials = new Set<Material>();
  things.traverse((o) => {
    if (!(o instanceof Mesh || o instanceof Sprite)) return;
    for (const m of [o.material].flat() as Material[]) {
      if (materials.has(m)) continue;
      materials.add(m);
      for (const value of Object.values(m)) if (value instanceof Texture) pictures.add(value);
    }
  });
  // Texture variants (for example different sampling or colour-space settings)
  // can share an image. Decode each actual image once per preparation, but let
  // Three initialize every distinct texture and manage its native residency.
  const images = new Set<HTMLImageElement>();
  for (const { image } of pictures) if (image instanceof HTMLImageElement) images.add(image);
  await Promise.all([...images].map(async (image) => { await image.decode().catch(() => {}); }));
  // The programs come last, as building them would send all pictures at once.
  for (const t of pictures) {
    if (!t.image) continue;
    renderer.initTexture(t);
    // Yield on the engine's time budget, not once per texture. Nested and
    // background-tab timers can turn cheap uploads into seconds of waiting.
    const rest = breathe();
    if (rest) await rest;
  }
  // The renderer passes over what is hidden or not in view, which would then hold up the race when it appears.
  // It makes its list during the call, so everything can be put back at once.
  const before: [Object3D, boolean, boolean][] = [];
  things.traverse((o) => { before.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
  let programs: Promise<unknown>;
  try { programs = renderer.compileAsync(things, camera, scene); } finally { for (const [o, visible, culled] of before) { o.visible = visible; o.frustumCulled = culled; } }
  await programs;
}
