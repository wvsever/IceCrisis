# runtime — isolated WebGPU scene runtime

Loads one verified scene package and renders it with three 0.188.0 `WebGPURenderer` and TSL node materials. Self-contained: nothing is imported from games/, and nothing is fetched except files of the package. Review-only DEV lane; nothing here grants a stage or a release. Follow the [Factory instructions](../AGENTS.md), [interfaces](../contracts/INTERFACES.md) and [WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games).

## Commands

Node 22.12 or later. Browser commands need Playwright's Chromium (a local or global `playwright`, or `AF_CHROMIUM=/path/to/chrome`) and a display, hence `xvfb-run`.

```sh
npm ci
npm test                                                   # unit, negative and architecture tests, no browser
xvfb-run -a -s '-screen 0 1280x720x24' npm run test:browser # software WebGPU, forced-WebGPU refusal, WebGL 2, device loss
node tests/fixture.mjs --out /tmp/af-fixture --cells 128    # synthetic package, never committed
node tools/package.mjs --store STORE --registry REGISTRY --scene AF-LANDSCAPE-001 --revision r-... --out PACKAGE
xvfb-run -a -s '-screen 0 1920x1080x24' node capture.mjs --package PACKAGE --out RESULTS --size 1920x1080
```

`package.mjs` packages only what `af_contracts resolve` accepts, so a revocation in the committed `contracts/registry.json` or in REGISTRY stops it. `AF_PYTHON` names the Python 3.11+ to use, default `python3`.

`optimize.mjs` makes a package small for loading: geometry through meshoptimizer and gzip, pictures as lossless WebP with the same pixels, and without the maps and texture coordinates that the runtime never reads (only `af-structure` reads coordinates). It takes a package and gives a package, which the loader, `capture.mjs` and `game-content.mjs` take as they take the original. It reads its own output back and stops if anything but the rounding of positions, normals and texture coordinates differs; the rounding is listed per file. Always start from the original; the small form is for delivery only.

```sh
node tools/optimize.mjs --package PACKAGE --out SMALLER --report REPORT.json --load-mbit 100
```

`--report` and `--load-mbit` are optional. The report holds size before and after and the largest errors, and with `--load-mbit` the time that Chromium needs to fetch, check and unpack each form over a line of that speed, without drawing.

`capture.mjs` takes `--cameras a,b`, `--profiles a,b` or `--cases camera:profile,...` (default: every pair), `--backend webgpu|webgl2`, `--threshold PIXELS` (only for instances whose descriptor has no LOD policy), `--timeout SECONDS`, `--no-build` and `--hardware` (visible browser, no software flags). Each case gives `<camera>--<profile>.png` and `.json`; `captures.json` lists them. The exit code is 1 for a wrong backend, any page or GPU error, an external request, a missing or duplicate case, a wrong size, a corrupt or blank image, or a page built from another commit. The output directory must be empty. `AF_COMMIT` overrides `git rev-parse HEAD`; `workingTreeDirty` in the receipt says whether runtime/ had uncommitted changes. `packageProducer` lists the commits that produced the package's revisions and whether any came from a modified worktree. `--no-build` reuses `dist/` and refuses at once if `dist/af-build.json` names another commit.

### Exact-revision capture and timing (AFR-10)

For matched DEV inspections, pass `--scene-revision r-...` using the immutable scene revision returned by the package producer. The loader rejects a different revision before starting Chromium. Every browser receipt must match the package manifest SHA-256 and exact scene descriptor identity verified by the capture process. `captures.json` includes `packageIdentity` and `timingsMs` (build, package verification, browser launch and total wall time); each case includes `wallMs` (context creation through PNG/receipt verification, excluding evidence writes and context cleanup). Build time is zero when `--no-build` is used. Use the same scene revision, cases, dimensions, backend, runner and dependency state for before/after timing comparisons. These measurements do not establish physical GPU performance or photographic acceptance.

### Reuse scene preparation for multi-angle captures

Add `--reuse-scene` to a multi-case capture to retain a single verified scene, browser context, renderer and loaded resources. Each view still selects its frozen camera and lighting, updates LODs, shadows and water, compiles any needed pipelines and waits for GPU completion. The receipt sequence must advance before a new original PNG can be recorded. A failed view stops the shared session and leaves the remaining cases missing; no automatic fallback or stale frame substitution. The default remains isolated capture per case until matched visual and performance evidence justifies changing it.

Compare the two modes with identical package, cases, dimensions, backend, source revision and runner; use separate empty output directories and `--no-build` for both after a single build. Compare per-case PNGs and receipts, and `captures.json` total wall time. `captureMode` records the selected mode. Runtime `timingsMs.totalMs` is cumulative in shared mode; use capture-level `wallMs` for per-view comparisons. No speedup is asserted without measurements. The browser regression suite exercises two views and a failed switch using software WebGPU.

For remote captures use the existing [REF agent instructions](../../remote-factory/docs/agent-instructions.md), including selective retrieval and SHA-256 verification. Local exact-revision selection does not extend the remote operation allowlist. Preserve untouched PNGs; keep derivative comparison sheets outside the original capture evidence directory.

### Matched software WebGPU capture benchmark (AFR-10)

Run the same immutable clean package on one CPU-only host, using one Vite build and alternating isolated/shared capture order:

```sh
xvfb-run -a node tools/benchmark-capture.mjs --package /tmp/office/package --out /tmp/office-benchmark --scene-revision r-REPLACE_WITH_EXACT_32_HEX_REVISION --cases office-front:clear-daylight,office-west:clear-daylight,office-roof:clear-daylight --size 960x540 --pairs 2
```

The output must not exist, its parent must exist, and both must be outside the repository. The package must have been produced cleanly from the current commit. The benchmark permits 2–4 distinct cases and 1–3 alternating pairs (default two), up to 1920×1080. It records separate page build time, package verification, browser launch, capture total and per-case wall times, exact package/receipt/PNG hashes and pixel differences. Original images remain in separate arm directories. A failed arm fails the benchmark; no speedup is asserted from incomplete results. Identical pixels do not establish photographic acceptance; nonidentical pixels require inspection before adopting the shared mode as default. The shared and isolated arms use the same prebuilt page. This is not a cold/warm package-build benchmark or a Cycles comparison, and no new scheduled CI work is introduced.

Historical reference: [run 53037620965](https://github.com/wvsever/IceCrisis/actions/runs/53037620965), job 164229017991, 31 December 2026: logged package generation 160.54 s, producer 111.15 s, compose 4.33 s, peak child RSS 3564.4 MiB, package 124.7 MB. The single fjord-overview/clear-daylight view reported 123917 ms runtime time at 1920×1080, with successful capture verification at commit d90da1fb6f68f90e44ffdd914e493f9a69364dff. This is historical telemetry, not a result of the matched benchmark or a claim of cold-cache performance.

### Verified contact sheets (AFR-10)

After a complete `capture.mjs` run, generate a browsable, paginated overview without rendering the scene again:

```sh
python3 ../tests/contact_sheets.py /tmp/captures --out /tmp/inspection-sheets --commit FULL_CAPTURE_COMMIT
```

This CPU-only utility uses Pillow (already pinned in the Factory Python CI dependencies) and the existing `check_captures.py` verifier. It requires the caller's expected source SHA, a successful complete capture manifest and valid original PNG/receipt hashes, dimensions, backend and camera identities. It produces up to 12 views per resized, explicitly labelled PNG page, an HTML index with relative links to untouched originals and their receipts, and `contact-sheets.json` with source and derivative hashes. The output must be a new directory separate from the evidence; keep the directory relationship intact when moving the files. Use the existing explicit `--allow-dirty` and `--allow-dirty-package` switches only for local DEV inspections. The sheet is a navigation aid, not photographic evidence or independent acceptance. No new render, AI enhancement, network access or GPU is needed. This tool consumes runtime capture manifests, not arbitrary photographs, Cycles manifests or REF response JSON; retrieve and verify remote originals using the existing REF procedure first.

`panorama.mjs` draws the scene in every direction from one point: `colour.png` (light without haze, sRGB-encoded after division by `range`), `data.png` (red: horizontal distance, green: share of land), a lossy `colour.webp` and a receipt. `--ring N` surrounds the eye with N turned copies of the scene. `--white LUX` sets which illuminance becomes 1; by default that of the sun.

The backdrop of Arctic Leap is made of four of these pictures, all with `--eye 0,3,4500 --ring 3`: an eye on the open sea 3.5 km outside the fjord mouth, and three copies of the landscape around it. The land keeps its place in all of them, and each sun stands where the game has it.

| Light | Arguments |
| --- | --- |
| daylight | `--sun-azimuth 117` |
| overcast | `--profile neutral-overcast --sun-azimuth 117 --sun-elevation 28.65 --white 45000` |
| golden-hour | `--profile golden-hour --sun-azimuth 117 --sun-elevation 8.02` |
| aurora | `--sun-azimuth 65.43 --sun-elevation 13.46`; the game gives it the colour of its moon |

`colour.webp` becomes `fjord-<light>.webp`. `data.png` is the same for every light, because only the light differs, and becomes `fjord-land.png`. The game accepts only the files that the owner approved, see [release_guard.py](../tests/release_guard.py).

`node tests/from-producer.mjs --geometry DIR --materials DIR --out DIR` wraps raw producer output in provisional descriptors for an interface check. Its output is not an asset revision.

## A landscape in a game

`src/land.js` puts a verified package behind a game that has its own renderer, camera, light and sea. `openLand(base, { at, keep, eyes, scale, anisotropy, pieces, shadows, structures, far, simple, late, follow, shade })` checks and reads the package, moves the scene so that `at` (east, south in metres) becomes the origin of the game, and gives `{ root, dispose, receipt }`. Nothing is turned. The level of detail of each part follows from its descriptor and the nearest of `eyes`; it is chosen once, or with `follow` for every picture from where the camera is. What follows the camera is left out where it does not look; with `shade`, a layer for the camera of the shadows, shadows come from the second level instead, and trees throw them with a shape of their own (`src/shade.js`): one side of each leaf, and of two leaves one that is twice as large. Call `look(camera, sun, floor)` with the DirectionalLight in its place and the height of the lowest ground, and only those throw a shadow whose shadow can reach the picture. `late` names parts to draw after the ground that mostly hides them. `swept` names parts that come without their own snow, where the game lays its own. `far` gives the land apart that no camera comes near, all of it or what lies more than so many metres from the eyes; a game that only ever paints it calls `painted()` afterwards, which frees its pictures, and `simple` names the parts, and their levels of detail, that a plainer material will do for. `pieces` names instances that the game wants to move or hide itself: `pieces` of the result has a group for each. `shadows` says within how many metres of the eyes structures cast shadows. `keep(kind, x, z, radius)` decides which floating ice may stay, so that no bear can take scenery for ice that the server knows.

```sh
node tools/optimize.mjs --package PACKAGE --out SMALLER          # optional: about a third of the bytes to load
node tools/game-content.mjs --package SMALLER --out CONTENT      # adapter, package and content.json with every hash, and the place it shows
cd ../../games/last-bear-standing
DEVELOPMENT_CONTENT=CONTENT npm run build:development            # writes dist-development/
npm run serve:development
python3 -m af_contracts verify-development ../../games/last-bear-standing/dist-development   # from contracts/
```

An ordinary build ignores the variable and holds none of it. Make CONTENT anew when the package or a module it uses changes; the [rules](../docs/lifecycle.md#use-in-development-builds-of-the-games) say more. `src/content.js` holds what the adapter and the runtime share: textures, materials and parts.

### Constructed environments in game development (PRG-12.03)

The existing verified package loader already consumes the structure table and the
authored `_afmask`, `_aftint` and UVs. The game adapter now accepts
`structures: { lampExposure, castShadows, glazingCondensation }`.
The optional condensation value is a normalized artistic moisture-film control (0–1, default 0), applied to eligible land windows. It is not a humidity or dew-point simulation. The detailed path favours lower panes; the simple path uses an average film. The receipt includes the value only when supplied. The first converts the authored
window luminance in cd/m² to the host game's light units; the second enables
shadow casting only on the verified full and simplified structure materials, including instanced
meshes. By default window emission is disabled; the existing distance-based
`shadows` policy remains intact for older callers. If `shadows` is supplied,
structure casting is limited to the existing distance/size eligibility; an
explicit `castShadows: false` disables structure casters only. Games using normalized
lighting explicitly request 1/420 (the existing scenery preview convention)
and shadows. This is a DEV approximation, not physical exposure calibration.

The receipt reports initial structure mesh count, instance count, shadow-casting mesh
count and lamp exposure. With `follow`, counts are an initialization snapshot;
`glow` can subsequently change exposure without changing the receipt. A zero count means the package contained no drawn
structure geometry, not that photographic verification succeeded. Non-structure
meshes and gameplay collision are unchanged. Existing revision/hash checks and
the isolated DEV-only build route are unchanged. Rebuild CONTENT to include the
new adapter; previously generated folders retain their original code.

## Package layout

A package is a copy of the needed part of the contracts store plus one manifest:

```text
af-package.json                                {"packageVersion":1,"buildKind":"isolated","scene":{"assetId","revision","contentSha256"}}
AF-LANDSCAPE-001/<revision>/descriptor.json    scene descriptor, schemas/scene.schema.json
<assetId>/<revision>/descriptor.json           one per dependency, schemas/asset.schema.json
<assetId>/<revision>/<files[].path>            GLB, PNG and JSON; other media types are not packaged and are reported as notLoaded
```

The small form has `"packageVersion": 2` and a `delivery` in its manifest: `source` (scene and SHA-256 of the manifest it was made from), `tools`, `files` and `omitted`. A delivered file lies beside where the original would (`terrain-lod0.glbz`, `snow.webp`). The receipt keeps the SHA-256 of the original and adds `delivered` with what came. An entry that the descriptor does not declare, other bytes or size, and any other GLB extension are refused.

The loader recomputes every descriptor identity and the size and SHA-256 of every file before use. It refuses other origins, redirects, unsafe paths, unknown versions, undeclared or cyclic dependencies, two revisions of one asset, GLB files with URIs or extensions (but for the two of the small form), every stage but DEV, and every release build. TST is refused too: receipts are checked by the build side, not in the browser.

### Deferred payloads (PRG-11.02, DEV)

The existing eager API and its complete receipt are unchanged. For future streaming adapters:

```js
import { openScenePackageIndex } from './src/loader.js';
const index = await openScenePackageIndex('/package/', { buildKind: 'isolated' });
const asset = index.assets.get(assetId);
const entry = asset.entries.get(relativePath); // declared size, SHA-256, role, media type
const file = await index.readFile(assetId, entry.path, { signal: abortController.signal });
```

Opening the index verifies the manifest, exact descriptor identities, stage, dependency closure and declared paths without requesting runtime payloads. Its `identity` describes descriptors only; it is not a full package receipt. Each read is constrained to a private snapshot of the verified file entries, checks origin, size, SHA-256 and GLB structure, and respects cancellation. Reads are not cached by the index; the engine's residency controller owns scheduling and eviction. Missing or corrupt deferred files fail at retrieval, not at index opening.

The existing viewer and game adapter still use the eager API. Actual streaming needs independently fetchable geometry files, a tile hierarchy and runtime mesh attachment/disposal. If multiple tiles or LODs are bundled into one GLB, fetching that GLB still retrieves all its bytes. No change to release guards or asset production authority.

The scene needs one file with role `material-table` (materials.json) for the landscape, and a second one for the surfaces if it has structures; map paths are relative to each. Geometry comes from `geometry.parts[].lods[]` (`file`, `node`, `geometricErrorMetres`).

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
- Rock: one tile set at 0.21, 1, 5.3 and 23 times its size, added rather than cross-faded. The small octave fades in below 55 m; the two large ones fade in with distance, because enlarged bands on near ground look like motion blur. Talus shows angular stones at three sizes instead of strata. The triangles' own face normal is mixed in with distance, fully where it leans away from the vertex normal, so breaks stay sharp; within 70 m it is not used, or every triangle would show. All of this is shading only: it casts no shadows and does not change silhouettes.
- What a pixel of rock costs: about 100 readings of maps became 10 to 30. Rock and snow read one packed map each (`createDetailTexture`: slope, luminance, and occlusion or roughness). Of three projections only the one or two that matter are read. Every octave, stone, chip, joint and the snow on top sits behind a branch on its own weight, which must be 0 where the branch ends. Inside a branch give `texture().grad()` or `.level()`, never the implicit form. Rock is not worked out under sure snow, nor deeper than 6 m under water. Software WebGPU runs all branches, so its time shows less than half of the gain.
- Rock close by (full within 70 m, gone by 320 m): four sets of joints and the gneiss layers are planes cut through the solid, so they turn corners without stretching. Lichen, iron stains and chipped faces come in patches, gravel only in hollows. Pits and knobs come from noise in the solid, and the tile set steps back where it would stretch: on faces seen edge on. The tide mark (weed, black algae, pale salt line below about 2 m) depends on world height only and shows at any distance.
- Snow on terrain (`groundCover`): `snow.png` of the terrain, sampled by position and broken up along ledges. Because a coarse level lies metres beside the true surface, each pixel follows its line of sight to `ground.png` first, from 700 m outwards; so patches keep their shape when the level changes. This costs 13 height samples per pixel. The switch budget is 2.5 pixels.
- Snow elsewhere (`snowCover`): mask R is thresholded against world-space noise, so edges do not depend on vertex spacing. Rock without a snow map uses this too, as does rock fill placed on the terrain, which carries its own snow.
- Glacial ice: mask A drives colour. Below about 0.3 it is debris, near 0.4 grey-white crust, towards 1 blue ice. Dark mask G (clefts) and thin veins lengthen the light path, which is what turns ice blue. Conchoidal flakes at three sizes, melt scallops and short runnels are procedural normals; layers, dust bands and joints are tone only, because drawn-out normals read as pencil hatching. Debris is thresholded against streaks and single stones, so moraines fray at the edge.
- Sea ice: mask A drives colour as in glacier ice. Walls are breaks: they show the glacial ice tiles and stronger flakes, not the scoured top. A hand's breadth above sea level is soaked and dark, with a damp band over it. Mask B on level ice marks slush, soaked grains in a film of melt water. Snow feathers out over the lips. Icebergs use the glacial ice material. The Cycles renderer follows the same recipe.
- Structures (`structure.js`): everything built shares one material, so a house or ship is one draw. Its nine surfaces are layers of two texture arrays, chosen per vertex by mask A. `_AFTINT` paints them; wear bares the material below along the `paint` map. Glass and snow need no maps. Paint chips and board grain fade to their mean with distance instead of flickering. Calculated memory of the two arrays at 1024 px: about 100 MB.
- What a pixel of a structure costs: about 18 filtered readings of maps became 8 to 10, and about 1,900 operations became 800 to 900. Glass, snow, ice and built surfaces are branches, and so are bare paint, rust, sea marks and settled snow; the rules for branches are those of rock. The noise is read only on the projections that count. A far piece can do with `createSimpleStructureMaterial`: `simple(node, level)` of `openLand` decides that per level of detail.
- `createCellTexture` in `noise.js` makes the stone and flake maps on the CPU at start-up.
- Ice under water: floating ice is baked in a second top-down draw cut at sea level, so an overhanging lip does not count as ice at the waterline. The bake also stores how close ice lies below the surface (blue). The water follows the refracted sight line over it in six samples, so the feet of floes and bergs glow. This works only inside the fine window, 280 to 1,100 m wide. The water itself stays opaque.
- Water: planar mirror pass at half resolution, filtered over the spread of wave slopes with eight taps. Only waves longer than about a metre bend the image; shorter ones blur it, because folding it over and over drew rings round every shape. three's `reflector()` is not used because its clip plane does not support reversed depth.
- LOD: the descriptor's policy is obeyed. `distance` compares its switch distances with the distance to the instance's bounding box; `fixed` names the level. `threshold` pixels (default 1) of projected error decide only for an instance without a policy. The receipt lists level, policy, distance and projected error per instance and a count per asset (`lod.summary`). The distance policy is calibrated to the composer's reference (1080 lines, 50°). For isolated DEV terrain reviews (`AF-TERRAIN-001` with a distance policy), the viewer additionally refines, never coarsens, the descriptor-selected level when its estimated error exceeds 2.5 pixels at the actual lens and physical viewport height (including DPR). The receipt records `terrainReviewMaxErrorPixels`, `descriptorLod` and `reviewRefined`; fixed policies, other assets, and the game adapter are unchanged. This ceiling is a review estimate based on measured vertex error and distance to the bounding box, not a bound on every pixel or evidence of improved photographic quality.
- Texture anisotropy is 8, or 4 on a software adapter; the receipt records it.

## Limits

- Evidence so far is SwiftShader on a CPU. No physical GPU, frame rate or GPU memory has been measured.
- WebGL 2 is a compatibility path checked for start-up and one frame, not for visual parity.
- Textures take their full size in graphics memory. Compressed formats were measured on 1 January 2027 and left out for now: files are no smaller than lossless WebP, so the gain is memory only (calculated 223 MB to about 131 MB for AF-LANDSCAPE-006 with normals left alone), and normals suffer. Take it up again when maps grow to 2048 pixels or there is a graphics card to measure on.

  | Map | UASTC (BC7 on the card) | BC5, two channels |
  | --- | --- | --- |
  | Colour (rock, snow, brick) | 52 to 59 dB | |
  | Occlusion, roughness, metalness of rock | 45 dB | |
  | Normals of rock, mean error | 3.4° | 1.5° |
  | Normals of glacial ice | 3.7° | 1.6° |
  | Normals of snow | 0.9° | 0.4° |
- Vertex colours, material variants, animation and textures compressed for the graphics card are not supported.
- Haze near the sun and ice transmission are approximations; mountains do not shadow the haze. The sky does not account for terrain occlusion beyond mask G.
- Shadow maps are redrawn when the camera moves, so a moving camera pays the full cost each frame.
- Sky luminances, ice path length and water colour are artistic estimates.
