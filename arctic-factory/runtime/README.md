# runtime — isolated WebGPU scene runtime

Loads one verified scene package and renders it with three 0.188.0 `WebGPURenderer` and TSL node materials. Self-contained: nothing is imported from games/, and nothing is fetched except files of the package. Review-only DEV lane; nothing here grants a stage or a release. Follow the [Factory instructions](../AGENTS.md), [interfaces](../contracts/INTERFACES.md) and [WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games).

## Commands

Node 22.12 or later. Browser commands need Playwright's Chromium (a local or global `playwright`, or `AF_CHROMIUM=/path/to/chrome`) and a display, hence `xvfb-run`.

```sh
npm ci
npm test                                                   # unit, negative and architecture tests, no browser
xvfb-run -a -s '-screen 0 1280x720x24' npm run test:browser # software WebGPU, forced-WebGPU refusal, WebGL 2, device loss
node tests/fixture.mjs --out /tmp/af-fixture --cells 128    # synthetic package, never committed
node tools/package.mjs --store STORE --scene AF-LANDSCAPE-001 --revision r-... --out PACKAGE
xvfb-run -a -s '-screen 0 1920x1080x24' node capture.mjs --package PACKAGE --out RESULTS --size 1920x1080
```

`capture.mjs` takes `--cameras a,b`, `--profiles a,b` or `--cases camera:profile,...` (default: every pair), `--backend webgpu|webgl2`, `--threshold PIXELS`, `--timeout SECONDS`, `--no-build` and `--hardware` (visible browser, no software flags). Each case gives `<camera>--<profile>.png` and `.json`; `captures.json` lists them. The exit code is 1 for a wrong backend, any page or GPU error, an external request, a missing or duplicate case, a wrong size, a corrupt or blank image, or a page built from another commit. The output directory must be empty. `AF_COMMIT` overrides `git rev-parse HEAD`; `workingTreeDirty` in the receipt says whether runtime/ had uncommitted changes.

`node tests/from-producer.mjs --geometry DIR --materials DIR --out DIR` wraps raw producer output in provisional descriptors for an interface check. Its output is not an asset revision.

## Package layout

A package is a copy of the needed part of the contracts store plus one manifest:

```text
af-package.json                                {"packageVersion":1,"buildKind":"isolated","scene":{"assetId","revision","contentSha256"}}
AF-LANDSCAPE-001/<revision>/descriptor.json    scene descriptor, schemas/scene.schema.json
<assetId>/<revision>/descriptor.json           one per dependency, schemas/asset.schema.json
<assetId>/<revision>/<files[].path>            GLB, PNG and JSON; other media types are not packaged and are reported as notLoaded
```

The loader recomputes every descriptor identity and the size and SHA-256 of every file before use. It refuses other origins, redirects, unsafe paths, unknown versions, undeclared or cyclic dependencies, two revisions of one asset, GLB files with URIs or extensions, every stage but DEV, and every release build. TST is refused too: receipts are checked by the build side, not in the browser.

The scene needs exactly one file with role `material-table` (materials.json); map paths are relative to it. Geometry comes from `geometry.parts[].lods[]` (`file`, `node`, `geometricErrorMetres`).

## API

```js
import { createRuntime, loadScenePackage } from './src/index.js';
const pkg = await loadScenePackage('/package/', { buildKind: 'isolated' });
const runtime = await createRuntime(pkg, { canvas, width, height, dpr: 1, mode: 'auto' });
await runtime.ready('fjord-overview', 'clear-daylight'); // pipelines compiled, two frames drawn, GPU idle
runtime.report();  // backend, camera, lighting, LODs, timings, frame counts, errors
runtime.dispose();
```

- `mode`: `auto` (native WebGPU, else three's WebGL 2 backend), `forceWebGPU` (throws unless native WebGPU started), `webgl2`. `backend.actual` is read from the backend object and its live device or context.
- Device loss sets `state` to `lost`, calls `onLost` and makes `render()` throw. Recover by disposing and calling `createRuntime` again with the same package.
- Page: `?camera=ID&profile=ID&mode=…&threshold=…&anisotropy=…&time=…`, receipt in `window.__afReceipt`.

## Rendering

- Depth is reversed 32-bit float, so near 0.1 m and far 14 km share one view.
- Light is physical (lux, cd/m²) and pre-exposed by EV100: 1.2 · 2^EV100 cd/m² maps to 1. Tone mapping is AgX, without bloom or grading.
- Sky recipes: slugs containing `overcast`, `clear` or `daylight`, `golden`. Optional numeric parameters: `luminanceScale`, `zenithScale`, `horizonScale`, `sunwardScale`, `cloudCover`, `cloudLuminance` (cd/m²), `glow`. Others are listed in the receipt as `ignored`. Haze colour is a tint; the sky sets its brightness. The PMREM environment is rendered from the same sky.
- Shadows: four cascades fitted to the view, up to 12 km, sharing one atlas. Lookups are offset along the normal by 2.2 texels of the cascade in use (`shadowReceiver`); less makes flat floes shade themselves in parallel stripes.
- Rock: one tile set at 1, 5.3 and 23 times its size, added rather than cross-faded, with separate talus and bedrock looks. Part of the triangles' own face normal is mixed into the vertex normal so breaks stay sharp. The larger octaves are shading only: they cast no shadows and do not change silhouettes.
- Snow edges: mask R is thresholded against world-space noise, so edges do not depend on vertex spacing.
- Glacial ice: mask A drives colour. Below about 0.3 it is debris, near 0.4 grey-white crust, towards 1 blue ice.
- Water: planar mirror pass at half resolution, filtered over the spread of wave slopes with eight taps. three's `reflector()` is not used because its clip plane does not support reversed depth.
- LOD: coarsest level whose geometric error projects to at most `threshold` pixels (default 1). A `fixed` policy is obeyed; for a `distance` policy the receipt also records the level the descriptor's distances would give (`descriptorLod`).
- Texture anisotropy is 8, or 1 on a software adapter; the receipt records it.

## Limits

- Evidence so far is SwiftShader on a CPU. No physical GPU, frame rate or GPU memory has been measured.
- WebGL 2 is a compatibility path checked for start-up and one frame, not for visual parity.
- Vertex colours, material variants, animation and compressed textures are not supported.
- Haze near the sun and ice transmission are approximations; mountains do not shadow the haze. The sky does not account for terrain occlusion beyond mask G.
- Shadow maps are redrawn when the camera moves, so a moving camera pays the full cost each frame.
- Sky luminances, ice path length and water colour are artistic estimates.
