/** Reads GLB files for a game. Which files there are, and what is done with them, is the game's. */
import { TextureLoader, type AnimationClip, type Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface Model { scene: Group; animations: AnimationClip[] }

/** The bytes behind an address of the page. `received` is told the size of each part that comes in. */
export async function readBytes(url: string, received?: (bytes: number) => void): Promise<ArrayBuffer> {
  const response = await fetch(url); if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  const parts: Uint8Array[] = [], reader = response.body.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); received?.(value.length); }
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return all.buffer;
}

/** A function that loads one model after another with the same settings. */
export function modelReader(received?: (bytes: number) => void): (url: string) => Promise<Model> {
  const loader = new GLTFLoader();
  // Images through <img>: the default way fetches blobs, which a page with a strict policy may not do.
  loader.register((parser) => { (parser as unknown as { textureLoader: TextureLoader }).textureLoader = new TextureLoader(parser.options.manager); return { name: 'plain-images' }; });
  return async (url) => { const { scene, animations } = await loader.parseAsync(await readBytes(url, received), ''); return { scene, animations }; };
}
