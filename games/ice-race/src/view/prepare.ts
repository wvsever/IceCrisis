import { Mesh, Sprite, Texture, type Camera, type Material, type Object3D, type Scene, type WebGLRenderer } from 'three';

const pause = () => new Promise<void>((done) => setTimeout(done, 0));

/**
 * Gets things ready to be drawn without holding up the page: the graphics card builds its programs in the background,
 * and pictures go to it one by one. `scene` has the light in which the things will stand.
 */
export async function prepare(renderer: WebGLRenderer, things: Object3D, camera: Camera, scene: Scene) {
  const programs = renderer.compileAsync(things, camera, scene), pictures = new Set<Texture>();
  things.traverse((o) => {
    if (!(o instanceof Mesh || o instanceof Sprite)) return;
    for (const m of [o.material].flat() as Material[]) for (const value of Object.values(m)) if (value instanceof Texture) pictures.add(value);
  });
  // Unpacking a picture takes longer than sending it, and can be done elsewhere.
  await Promise.all([...pictures].map(async ({ image }) => { if (image instanceof HTMLImageElement) await image.decode().catch(() => {}); }));
  for (const t of pictures) { if (t.image) renderer.initTexture(t); await pause(); }
  await programs;
}
