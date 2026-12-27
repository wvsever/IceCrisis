import { existsSync } from 'node:fs';
import type { Plugin } from 'vite';
import { MODEL_IDS, SOUND_IDS } from './src/assets/ids.ts';
import { defineConfig } from 'vitest/config';

/** The built page may only talk to its own origin; the browser enforces it. Textures inside a model arrive as blobs made by the page itself. */
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; media-src 'self'; base-uri 'none'; form-action 'none'";

const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
};

/** Unreviewed factory drafts, for local play only: the folder is ignored by Git, and only the development server uses it. */
const found = (file: string) => existsSync(new URL(`drafts/${file}`, import.meta.url));
const drafts = MODEL_IDS.filter((id) => found(`${id}.glb`)), sounds = SOUND_IDS.filter((id) => found(`${id}.wav`));

export default defineConfig(({ command, isPreview }) => ({
  base: './',
  define: {
    DRAFT_MODELS: JSON.stringify(command === 'serve' && !isPreview ? drafts : []),
    DRAFT_SOUNDS: JSON.stringify(command === 'serve' && !isPreview ? sounds : []),
  },
  plugins: [contentPolicy],
  test: { include: ['tests/**/*.test.ts'] },
  // Loaded on demand by the game; finding them late would reload the page while it starts.
  optimizeDeps: { include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js', 'three/examples/jsm/utils/SkeletonUtils.js', 'three/examples/jsm/utils/BufferGeometryUtils.js', 'three/examples/jsm/libs/meshopt_simplifier.module.js'] },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
}));
