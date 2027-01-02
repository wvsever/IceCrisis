# scenes

Scene layouts and the composer (AF-COMP). Layouts are reviewed source; everything composed from them is generated output and stays outside the repository. Follow the [Factory instructions](../AGENTS.md), [interfaces](../contracts/INTERFACES.md) and [roadmap](../docs/roadmap.md).

| Path | Contents |
| --- | --- |
| AF-LANDSCAPE-001.layout.json | Tiles, floes, nine cameras, three lighting profiles, LOD policies, clearance anchors |
| AF-LANDSCAPE-002.layout.json | The same fjord with a settlement, harbour, ships and platforms; seven cameras and an afternoon light |
| AF-LANDSCAPE-004.layout.json | The bay before the glacier, for Last Bear Standing: five kinds of iceberg around the ice of the game at (-470, -6620); five cameras. No boats, so no clear channel |
| AF-LANDSCAPE-005.layout.json | The way home, for Arctic Rescue: a small station on the open coast behind the shore of the game at (1880, 420), with a raised station, a field outpost, five offices, a field camp of round huts and cabins, and three sampled cabins along the coast; nine cameras |
| AF-LANDSCAPE-006.layout.json | The head office with its car park on the frozen fjord, for Charge Rage; seven cameras |
| AF-LANDSCAPE-007.layout.json | 3.2 km of the real Atlantic road with its four bridges and a small village, for Bear Left Rally; thirteen cameras |
| AF-LANDSCAPE-008.layout.json | A working harbour on the shore of 002, almost all of it from [YAML definitions](../definitions/README.md), with two collections; seven cameras. Level 3 of [Last Ice](../../games/last-ice/README.md) plays in it |
| AF-LANDSCAPE-009.layout.json | An industrial estate on a level stretch of the open coast: power station, process plant, gas terminal, halls, tanks, silos and containers from [YAML definitions](../definitions/structures/industrial/README.md) on one rock fill; five cameras. No game uses it |
| preview_structures.py | Renders single structure parts on a review islet, or with `--together 8` eight side by side |
| layout.schema.json | Structure of a layout. Unknown keys are refused. |
| af_scenes/ | Validation, composition and clearance check. Standard library only, except `check`, which needs NumPy |
| build_landscape.py | Checkout to runtime package in one command |
| review_landscape.py | Builds what changed, draws it in both renderers and compares it with an earlier run |
| tests/ | Unit tests on the fixture profile |

## Commands

Run from this directory. The canonical interpreter is the Python bundled with Blender 4.5.14 (`4.5/python/bin/python3.11`). `build_landscape.py` compares the interpreter's place and the SHA-256 of its executable and NumPy core with that release; the same version numbers from another build are reported as not canonical. Exit status is 0 for success, 1 for invalid input or a failed check, 2 for wrong usage.

```sh
python build_landscape.py --out DIR [--scene AF-LANDSCAPE-002] [--profile fixture|full] [--allow-dirty] [--small] [--cache DIR [--steps] | --no-cache] [--jobs N]
python -m unittest discover -t . -s tests
python -m af_scenes validate AF-LANDSCAPE-001.layout.json
python -m af_scenes compose --layout F --built DIR --materials DIR [--surfaces DIR] --commit SHA --store DIR [--profile fixture|full] [--registry FILE] [--dirty]
python -m af_scenes check --scene STORE/AF-LANDSCAPE-001/REVISION/descriptor.json --layout F --built DIR
```

`build_landscape.py` also needs `node`. `--small` also makes `package-small/`, the [form for games to load](../runtime/README.md); use `package/` for everything else. It writes `built/`, `materials/`, `store/`, `registry.json`, `package/` and `build-report.json` with measured time per stage. It refuses a worktree with changes in arctic-factory/ unless `--allow-dirty` is given; the report and every descriptor then say so. The packaging step resolves the scene first and refuses any closure member that is revoked in `contracts/registry.json`.

[`../setup_cloud.sh`](../setup_cloud.sh) installs that interpreter, the whole of Blender and the npm packages on CPU-only Linux, such as a Claude Code Cloud container, and names the interpreter `$AF_BLENDER_PYTHON`.

### Side by side, and only what changed

The land, the structures and both texture sets are made at the same time, as many processes as there are CPUs; with less than 7 GB of free memory, or `--jobs 1`, one after the other. Every finished step is kept in a cache: `--cache DIR`, else `AF_CACHE`, else `~/.cache/arctic-factory`, at most `AF_CACHE_GB` (10) large.

- **What is a step:** the terrain fields, each of terrain, glacier and sea ice, every single structure part, each texture set, and the whole landscape at one commit.
- **When it is made again:** when the source of a Factory module it can reach has changed, a data file such a module names, its arguments, or the interpreter, NumPy, zlib or processor features. Nothing needs to be cleared by hand.
- **What the cache cannot see:** a module imported under a computed name, a data file whose path is not written as a string in the code, and anything read from the network. Name such a file in the code, or a directory below `sources/`.
- **After a stop or a failure:** run the same command with a new `--out`. Finished steps are not made again.
- **From runner to runner:** with `--steps` the cache keeps the steps this build made or used and nothing else, and not the finished landscape. The [capture workflow](../../.github/workflows/remote-factory-landscape.yml) carries them from run to run on `main`; pull requests read them. The office landscape takes about 300 s without them, 120 s when one building changed and 35 s when nothing below it did, on four processors.
- **Proof of reproducibility:** build with `--no-cache`. The CI does.

### Matched package cache benchmark (AFR-10)

Run with canonical Blender 4.5.14 Python from a clean checkout, using a new directory outside the repository:

```sh
python benchmark_package_cache.py --out /tmp/af-package-benchmark --scene AF-LANDSCAPE-006 --profile fixture --jobs 1
```

The default is a cheap fixture profile; explicitly choose `--profile full` for representative full asset production. It measures three fresh subprocesses on the same host: cold population of an empty private 10 GB Factory cache, whole-landscape restore, and step-only reuse (the existing `--steps` path). The last arm can trim the private cache; never pass a real shared cache directory. Each arm retains its build report, log and original package. Exact revision maps, package tree SHA-256, manifest SHA-256, bytes, effective job count and toolchain must agree before comparisons are accepted. A whole-cache miss or absence of producer reuse fails the corresponding experiment rather than pretending it was a cache hit. The final JSON records process wall time, builder timings, peak child RSS, actual cache-hit status and speedup; incomplete experiments are marked failed. This measures the Factory cache, not a cold OS page cache, remote cache transport, runner queue, or rendering. Cold timing includes cache population. No additional CI schedule or performance target is introduced. Use separate new directories for repetitions and inspect the raw logs.

`build-report.json` says per stage whether it came from the cache. Revisions contain the commit, so a new commit composes, checks and packages again, in about ten seconds.

### Look, correct, look again

```sh
source ~/.local/share/arctic-factory/env.sh                          # written by setup_cloud.sh
$AF_BLENDER_PYTHON review_landscape.py --out /tmp/look-1
# change something
$AF_BLENDER_PYTHON review_landscape.py --out /tmp/look-2 --before /tmp/look-1 --allow-dirty
```

`review_landscape.py` builds through the same cache, draws each `--cases camera:light,...` with Cycles and in the software WebGPU viewer, from one camera and in one size, and writes `sheet.png`: before, after, and the difference four times as strong. A picture comes from the cache only when the exact package bytes, source commit, renderer identity, camera, light and settings match. A new revision or commit intentionally invalidates the picture cache even when appearance is unchanged; producer build-step caching is unaffected. `--package` photographs an existing package. Cached PNGs and receipts are restored into a private staging directory and checked before delivery; an invalid entry becomes a cache miss. The review report records the exact package tree and manifest hashes, original PNG and receipt SHA-256 per view, and whether it was reused. The existing cache is local to the configured directory, not a shared remote service; old appearance-only picture entries are not reused. Each picture keeps the receipt of its renderer, and `review.json` holds the measured differences, times and hashes of the inputs. The pictures are small by default (640x360, 24 samples): enough to see a change, too coarse to judge the finest detail.

For high-quality CPU reference comparisons, select the existing Cycles profile rather than only increasing samples:

```sh
$AF_BLENDER_PYTHON review_landscape.py --scene AF-LANDSCAPE-006 --cases office-front:clear-daylight,office-entry:neutral-overcast --quality inspection --threads 4 --out /tmp/office-inspection
```

`inspection` defaults to 1280x720 and 160 samples; `full` to 1920x1080 and 768 samples. They also increase bounce limits and tighten adaptive noise thresholds, as in the direct Blender renderer. `--size` and `--samples` override the profile defaults; `--seed` defaults to 1 and `--threads 0` uses automatic CPU threads. Both backends use the selected image dimensions. Cycles cache keys and comparison receipts distinguish quality, sample count, seed and thread settings; older review receipts are interpreted as the historical preview configuration. WebGPU cache keys do not depend on Cycles settings. Keep settings identical for before/after differences; changes to quality are not photographic improvements by themselves.

The sheet also marks places that may be wrong: no detail in the light or the dark, nothing to see close to the camera, and a pattern that comes back at a fixed distance. These are simple measures of brightness ([compare.mjs](../runtime/compare.mjs)). Calm water counts as flat, a fence as a pattern, and a fault without such a sign is not found. Somebody has to look at the picture.

### Photographic structure and object cameras (AFR-10)

`preview_structures.py` supports its existing views plus `front-elevation`, `rear`, `right-elevation`, `left-elevation`, `overhead`, `isometric` and `material-closeup`.

```sh
$AF_BLENDER_PYTHON preview_structures.py --out /tmp/asset-views --part PART_NAME --views front-elevation,rear,left-elevation,right-elevation,overhead,isometric --size 1920x1080 --focal-length-mm 50 --reuse-scene
```

Replace PART_NAME with a producer part. The shared `camera_presets.py` calculates perspective camera positions from world-space bounds, subject yaw, image aspect and vertical field of view. Focal length uses a 24 mm vertical full-frame-equivalent gate; the default is the existing 34-degree vertical FOV. Full-subject presets fit all eight bounding-box corners; near and material views deliberately crop. Low elevation views may raise their target to satisfy minimum eye height. Overhead is near-nadir (89.5 degrees), and isometric is an isometric-like perspective, not orthographic. Group views retain their single group camera and honour the chosen aspect and lens. These are inspection views, not calibrated reference-photo matches or guaranteed unobstructed interior views.

The camera records are ordinary immutable scene descriptor inputs, so the existing Cycles and WebGPU paths can use the same positions and vertical FOV. The preview command itself uses software WebGPU. No REF allowlist expansion is made here. Geometry tests cover framing and cardinal directions independently of a GPU; photographic qualification still requires inspecting original renders.

### Explicit photographic poses and interior inspection

Add `--camera-plan /tmp/cameras.json` to `build_landscape.py`, `review_landscape.py` or `preview_structures.py` to append up to 32 data-only custom views. A plan is an array of camera records in world-space metres, Y up. Example coordinates below are illustrative, not a measured Aguilonius reference pose; substitute the actual positions from the scene layout or photographic calibration.

```json
[
  {
    "id": "photo-reference",
    "purpose": "Manually matched photographic perspective",
    "position": [20, 3, 35],
    "target": [0, 4, 0],
    "focalLengthMm": 50,
    "near": 0.1,
    "far": 14000
  }
]
```

Use either `focalLengthMm` (24 mm vertical full-frame-equivalent gate) or `verticalFovDegrees`, not both. Existing camera IDs cannot be replaced. Camera positions must obey layout bounds, the minimum eye height and existing clearance checks; the fjord's protected camera set is unchanged. For close interiors select explicit positions and targets from actual geometry; this does not guarantee room clearance or visibility, and existing landscape clearance checks may reject interior views. The preview layout provides the actual placed object transforms. No new interior geometry is inferred.

```sh
$AF_BLENDER_PYTHON review_landscape.py --scene AF-LANDSCAPE-006 --out /tmp/office-photo --camera-plan /tmp/cameras.json --cases photo-reference:neutral-overcast --size 1920x1080 --samples 64
```

Custom landscape builds retain `capture.layout.json` with its exact SHA-256 in `build-report.json`. The whole-package cache includes the normalized layout hash; unchanged producer stages still use their existing caches. Both renderers use the same camera pose in the resulting descriptor. Existing packages cannot be modified by `review_landscape.py --package --camera-plan`; build a new revision. For comparisons, reuse the same plan, lighting profile, aspect and output settings. This is manual pose input, not automatic reference-photo alignment. The remote gateway allowlist remains unchanged.

## How a scene is composed

- **Assets:** counts, bounds and materials are read from the GLB files, and every hash is compared with the producer's metadata. Compose must run on the interpreter that built the geometry; another one is refused.
- **Revisions:** the same layout, build output, commit and interpreter give the same revisions. The commit is part of a revision, so a new commit gives new revisions even for identical geometry.
- **LOD:** a policy sets the error allowed in pixels and minimum distances. Switch distances are computed per part from its measured error.
- **Floes:** the explicit floes are placed first. Drift floes come from the producer, minus those that touch an explicit floe or a keep-out circle. A floe within `clearChannelHalfWidthMetres` (85 m) of the channel centre stops the build; 0 means that no boat has to pass.
- **Structures:** `y` is metres above the sea, `ground` for the highest ground under the part, `floe` for the level that a quarter of the ice stays below, under a part of AF-SEAICE-002 on a floe, or `beside` for the level of an earlier placement. Ground that rises more than `maxGroundRangeMetres` under a part stops the build. `fill` lays rock fill, 12 m deep, under a part on rough ground.
- **Collections:** `structures.collections` fills sites with the members of a [collection of YAML definitions](../docs/structure-definitions.md#variants-and-collections); reading the layout turns them into placements.
- **Assets in part:** a scene holds every part of an asset that it uses. For an asset named in `structures.onlyPlaced` it holds the placed parts only, and the descriptor lists them. Do not name an asset there if the game puts parts of it somewhere by itself.
- **Clearance anchors:** each names a producer anchor; the composer writes its built position. The landings follow the terrain if it changes. The cameras do not.
- **Checks:** `check` tests cameras, channel, floe depth and the waterline view of the glacier against the LOD0 triangles. A ship must float clear of the ground, a platform must stand in water and neither may reach into the channel. Every foot of a land part must reach the ground or rock fill, which must not rise into it.

## Lighting

| Profile | Sun | Intent |
| --- | --- | --- |
| neutral-overcast | 215° / 32°, 12 klx | Inspection. Weak directional light and thin haze keep relief readable. |
| clear-daylight | 155° / 28°, 82 klx | Lights the glacier front and west wall, with the east wall partly in shade |
| golden-hour | 318° / 9°, 26 klx | Low sun behind the west wall. In AF-LANDSCAPE-004 at 162°, up the fjord, so that it reaches the glacier |
| afternoon-daylight | 228° / 30°, 82 klx | AF-LANDSCAPE-002 only. Lights the settlement on the east shore |

Azimuth is clockwise from up-fjord. All values are artistic estimates, not measurements of a place, date or latitude.

## Limits

- Composition was reviewed on a software renderer only. There is no physical-GPU evidence and no independent review.
- No game adapter has been tested. Collision and navigation belong to the games.
- The fixture profile proves the pipeline, not the look: its terrain and front differ from the full build.

### Manual targeted full landscape captures

The existing [Arctic Factory visual capture workflow](https://github.com/wvsever/IceCrisis/actions/workflows/arctic-factory-visual.yml) can be run manually with one camera, lighting profile and image size, or the default full matrix. An optional exact commit SHA must be an ancestor of main; blank uses the dispatch revision. Select the same camera/light/size for a matched before/after pair and use the originals and receipts from the artifacts. The camera choices are validated against the pinned AF-LANDSCAPE-001 layout; selecting all uses that revision's camera inventory. This manual workflow is separate from the REF request gateway and is not an acceptance or release process.
