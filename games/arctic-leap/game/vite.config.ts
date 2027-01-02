import { existsSync } from 'node:fs';
import type { Plugin } from 'vite';
import { sharedModels } from '../../../tools/assets/vite.ts';
import { MODELS } from './models.ts';
import { MODEL_IDS, SOUND_IDS } from './src/assets/ids.ts';
import { defineConfig } from 'vitest/config';
import { configuredBear, stagedBearPlugin } from './staged-bear.mjs';
import { staticBuildStage, configuredStaticBear, staticOutDir, staticBearPlugin, legacyBuildPlugin } from './static-bear.mjs';

/** The built page may only talk to its own origin; the browser enforces it. WebAssembly is for the simplifier of three.js, which comes with the page. Textures inside a model arrive as blobs made by the page itself. */
const POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; media-src 'self'; base-uri 'none'; form-action 'none'";

// Browser fixtures run as Vite pages, not as the production build. Prevent
// Playwright trace/screenshot writes from triggering HMR and disposing live
// graphics devices. Provide an explicit empty favicon for synthetic pages.
const fixtureIsolation: Plugin = {
  name: 'graphics-fixture-isolation',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      if (request.url === '/favicon.ico') {
        response.statusCode = 204;
        response.end();
      } else next();
    });
  },
};

const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
};

/** Unreviewed factory drafts, for local play only: the folder is ignored by Git, and only the development server uses it. */
const found = (file: string) => existsSync(new URL(`drafts/${file}`, import.meta.url));
const drafts = MODEL_IDS.filter((id) => found(`${id}.glb`)), sounds = SOUND_IDS.filter((id) => found(`${id}.wav`));

const LONGEST = ['varied-course', 'journey', 'climb', 'ocean-node', 'course', 'recovery-scene'];
class LongestFirst {
  sort<T extends { moduleId: string }>(files: T[]): T[] {
    const place = (f: T) => { const at = LONGEST.findIndex((name) => f.moduleId.endsWith(`/${name}.test.ts`)); return at < 0 ? LONGEST.length : at; };
    return [...files].sort((a, b) => place(a) - place(b) || a.moduleId.localeCompare(b.moduleId));
  }
  shard<T>(files: T[]): T[] { return files; }
}

export default defineConfig(({ command, mode, isPreview }) => {
  const stage = staticBuildStage({ command, mode, isPreview });
  // Explicit review builds only; ordinary preview, dev server and default
  // build cannot enable diagnostic camera selection through a URL parameter.
  const diagnosticCamera = command === 'build' && (mode === 'vpt-camera' ||
    (!!stage && process.env.ARCTIC_LEAP_VPT_CAMERA === '1'));
  const staticSelection = stage ? configuredStaticBear({ stage, drafts, sounds }) : null;
  const staged = staticSelection ? null : configuredBear({ command, isPreview, drafts, sounds });
  return ({
  base: './',
  ...(staticSelection ? { publicDir: false as const } : {}),
  define: {
    'import.meta.env.ARCTIC_LEAP_VPT_CAMERA': JSON.stringify(diagnosticCamera ? '1' : ''),
    'import.meta.env.ARCTIC_LEAP_STATIC_STAGE': JSON.stringify(staticSelection?.stage ?? ''),
    'import.meta.env.ARCTIC_LEAP_STAGED_BEAR': JSON.stringify(staged?.file ?? ''),
    DRAFT_MODELS: JSON.stringify(command === 'serve' && !isPreview ? drafts : []),
    DRAFT_SOUNDS: JSON.stringify(command === 'serve' && !isPreview ? sounds : []),
  },
  plugins: [contentPolicy, fixtureIsolation, ...(staged ? [stagedBearPlugin(staged)] : []),
    ...(staticSelection ? [staticBearPlugin(staticSelection)] : [sharedModels(MODELS, { levels: true }), legacyBuildPlugin()])],
  // The Arctic Engine lies outside the game, and uses the game's three.js.
  resolve: { dedupe: ['three'] },
  // Files run beside each other, one on each CPU. Without times from an earlier run Vitest starts the largest file first, and the longest one would come late and keep the others waiting.
  test: { include: ['tests/**/*.test.ts'], maxWorkers: '100%', sequence: { sequencer: LongestFirst } },
  // Loaded on demand by the game; finding them late would reload the page while it starts.
  optimizeDeps: { include: ['three', 'three/webgpu', 'three/tsl', 'three/examples/jsm/loaders/GLTFLoader.js', 'three/examples/jsm/utils/SkeletonUtils.js', 'three/examples/jsm/utils/BufferGeometryUtils.js', 'three/examples/jsm/libs/meshopt_simplifier.module.js'] },
  server: { port: 5173, strictPort: true, fs: { allow: ['../../..'] }, watch: { ignored: ['**/gpu-ci-results/**', '**/test-results/**', '**/playwright-report/**'] } },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 900,
    ...(staticSelection ? { outDir: staticOutDir(staticSelection.stage), emptyOutDir: true, copyPublicDir: false } : {}) },
});
});
