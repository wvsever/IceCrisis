import { TextureLoader, type AnimationClip, type Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** The models that the owner approved for Arctic Leap, read from there unchanged. */
export const FILES = ['polar-bear-cub.glb', 'iceberg.glb', 'arctic-fish.glb'] as const;
interface Loaded { scene: Group; animations: AnimationClip[] }
export interface Models { bear: Loaded; berg: Group; fish: Loaded }
export async function loadModels(): Promise<Models> {
  const loader = new GLTFLoader();
  loader.register((parser) => { (parser as unknown as { textureLoader: TextureLoader }).textureLoader = new TextureLoader(parser.options.manager); return { name: 'plain-images' }; });
  const [bear, berg, fish] = await Promise.all(FILES.map(async (file) => { const r = await fetch(`models/${file}`); if (!r.ok) throw new Error(`${file}: ${r.status}`); return loader.parseAsync(await r.arrayBuffer(), ''); }));
  return { bear: { scene: bear!.scene, animations: bear!.animations }, berg: berg!.scene, fish: { scene: fish!.scene, animations: fish!.animations } };
}
