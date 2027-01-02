# Frozen shared interfaces (contract version 1)

Technical freeze for M1–M3, so workstreams can proceed in parallel. AF-ARCH owns this file; a change here needs every affected owner's agreement. The [asset contract](../docs/asset-contract.md) and [lifecycle](../docs/lifecycle.md) remain normative; this file fixes the details they leave open.

## Layout and languages

| Path | Contents |
| --- | --- |
| contracts/schemas/*.schema.json | JSON Schema 2020-12: asset, scene, model, engine-module, qualification, source-receipt, stage-receipt, registry, catalogue |
| contracts/af_contracts/ | Python 3.11+ standard library only. Validation, canonical hashing, registry, stage guard, CLI (`python -m af_contracts`) |
| sources/receipts/*.json | Source receipts |
| producer/af_producer/ | Python + NumPy, runs under Blender 4.5.14's bundled Python and plain CPython. `bpy` is imported only by modules named `blender_*.py` |
| scenes/*.layout.json, scenes/af_scenes/ | Scene layouts and the composer (Python) |
| runtime/ | Self-contained ESM package pinned to three 0.188.0; no imports from games/ |
| tests/ | Cross-component and negative fixtures. Unit tests live beside their component in a `tests/` directory (Python unittest, node --test) |

Generated output goes to a caller-supplied `--out` directory outside the repository. Nothing writes into development/ or assets/.

## Canonical serialization and revision identity

- Canonical JSON: UTF-8, no BOM, object keys sorted by Unicode code point, separators `,` and `:`, no trailing newline, non-ASCII emitted literally, strings must be NFC. NaN, infinities, duplicate keys and integers beyond ±(2^53−1) are rejected. Finite floats use the ECMAScript shortest round-trip form; −0 and integral floats serialize as integers (`1.0` → `1`).
- `revision` = `r-` + the first 32 lowercase hex characters of SHA-256 over the canonical descriptor with `revision`, `stage` and `stageReceipt` removed. `contentSha256` in a dependency is the full 64-character digest of the same bytes.
- Array order is significant. `files` are sorted by `path`, `dependencies` by `assetId`; unsorted input is rejected, not repaired.
- Integral floats beyond ±(2^53−1), such as `1e21`, are rejected as unsafe integers.
- IDs match `^AF-[A-Z]+-[0-9]{3}$`. Paths are relative POSIX, with no `..`, `.`, empty segment, backslash, drive, leading `/`, URI scheme or control character. `: % ? #`, invisible characters, reserved device names and segments that end in a dot or have edge whitespace are refused too.

- Build time and peak memory are measurements, not content: they live in the build report (`timings.json`) keyed by revision, never in the descriptor, because they would change the revision on every run.
- The canonical build interpreter is the Python and NumPy bundled with Blender 4.5.14. NumPy versions differ in the last bits, so revisions are only comparable between builds by that interpreter. Reproducibility across CPU models is not yet established.

- Models of the 3D Factory and engine modules (added by AF-R04) have their own IDs, `arctic-fish` or `arctic-engine/core`, and `revision` is the whole `contentSha256`. Nothing changes for `AF-` assets. [How they are kept](README.md#models-and-engine-modules).

## Coordinates and units

Metres. Runtime: right-handed, Y-up, −Z is up-fjord (towards the glacier), +X is right, sea level is Y = 0. Blender (x, y, z) = runtime (x, −z, y). The scene origin is on the water in the fjord mouth. Heightfields are float32 arrays `[row, col]`: row increases with +Z, column with +X; vertices lie on grid corners, so neighbouring tiles share an identical border row or column.

## Reference landscape extents (AF-LANDSCAPE-001)

Original synthetic terrain, labelled as artistic source; never presented as surveyed geography. Landscape extent: X −6000…6000, Z −11000…1000. The fjord axis is x = c(z), with c the producer's documented centreline. The channel is at least 700 m wide at water level for z in −7000…1000. The glacier terminus lies near z = −7000 and rises 30–90 m above the water. Walls reach 700–1500 m. The producer publishes `heightAt(x, z)`, `centreline(z)` and shore anchors.

| Asset | Contents | Producer |
| --- | --- | --- |
| AF-TERRAIN-001 | Terrain tiles, walls, ridges, seabed skirt, masks | AF-PROD |
| AF-GLACIER-001 | Terminus, crevasses, seracs, tongue surface | AF-PROD |
| AF-SEAICE-001 | Irregular foreground floes; no replacement for the approved floe | AF-PROD |
| AF-MATERIAL-001 | rock, snow, sea-ice and glacial-ice PBR tile sets | AF-MAT |
| AF-LIGHT-001 | Lighting recipes: neutral-overcast, clear-daylight, golden-hour | AF-COMP |
| AF-LANDSCAPE-001 | Scene | AF-COMP |

Structures are generic original designs and stand in any scene:

| Asset | Contents | Producer |
| --- | --- | --- |
| AF-HOUSE-001 | Greenlandic and Norwegian buildings | AF-PROD |
| AF-PLATFORM-001 | Drilling and production platforms | AF-PROD |
| AF-SHIP-001 | Ships at rest | AF-PROD |
| AF-PROP-001 | Jetties, boathouse, containers, tanks, masts, racks, rock fill | AF-PROD |
| AF-ROCK-001, AF-ICEFORM-001, AF-PLANT-001, AF-PROP-002, AF-COURSE-001, AF-RUIN-001, AF-STATION-001, AF-SEAICE-002, AF-ROAD-001 | Items for games of many kinds, made from families as [items.json](../producer/af_producer/structures/items.json) says: one asset per theme, so that a game packages only the themes it places | AF-PROD |
| AF-HOUSE-002, AF-STATION-002, AF-HARBOUR-001, AF-OFFICE-001, AF-INDUSTRY-001, AF-SHIP-002, AF-NATURE-001 | Generated variations; every part comes from a [YAML definition](../docs/structure-definitions.md). Single parts of the other assets may come from one as well: their metadata then has `definition` | AF-PROD |
| AF-MATERIAL-002 | Surface tile sets for structures, one per entry of `surfaces.py` | AF-MAT |
| AF-LANDSCAPE-002 | The fjord with a settlement, ships and platforms | AF-COMP |
| AF-LANDSCAPE-006 | The head office and its car park on the frozen fjord | AF-COMP |
| AF-TERRAIN-003 | Ground of the Atlantic road near Storseisundet from height data of Kartverket, with the bed of the road | AF-PROD |
| AF-LANDSCAPE-007 | The Atlantic road with its four bridges, in the frame of `sources/measured/atlantic-road.json` | AF-COMP |
| AF-LANDSCAPE-008 | A working harbour: quays, a bridge, ships, houses and natural arrangements made from YAML definitions, on the ground of AF-LANDSCAPE-002 | AF-COMP |
| AF-LANDSCAPE-009 | An industrial estate on the open coast, made from YAML definitions, on the ground of AF-LANDSCAPE-002 | AF-COMP |
| AF-TERRAIN-002, AF-LANDSCAPE-003 | Review islet and generated preview scene for single parts; never part of a landscape | AF-COMP |

## Mesh and GLB contract

- `af_producer.mesh.Mesh`: `positions` float32 (N,3) runtime space, `normals` float32 (N,3) unit length, `uvs` float32 (N,2) in metres divided by the material's `tileMetres`, `colors` optional uint8 (N,4), `indices` uint32 (M,3) counter-clockwise, `material` name.
- Vertex colour channels are surface masks, not albedo: R snow cover, G ambient occlusion, B wetness/shore, A relative light path in ice (0 opaque debris or bare rock, about 0.4 weathered crust, 1 fresh or deep ice). Linear.
- Material names: `af-rock`, `af-snow`, `af-sea-ice`, `af-glacial-ice`. Terrain is one `af-rock` primitive, snow being blended at runtime from the snow map of the terrain asset, or through mask R where there is none.
- Structures use the one material `af-structure`, or a whole part has `af-rock` (rock) or `af-glacial-ice` (ice). With `af-structure`, mask A is not light but the index of the surface, in the order of `af_producer/structures/surfaces.py`, which `runtime/src/structure.js` repeats and a runtime test compares. Append only; the last entry added is `asphalt`. Mask B is wetness, which also keeps snow off: parts that stand in the sea are wet near the water, unless the part is marked `dry`.
- Structures carry a second attribute `_AFTINT` (UNSIGNED_BYTE normalized VEC4): RGB paint colour in sRGB, A wear from 0 new to 1 derelict, or for glass the light from inside.
- Structure frame: the front or bow faces −Z. Y = 0 is the ground for land parts, whose foundations go down to about −3 m, and sea level for water parts. Small things that lie on the surface, such as a crate or a cone, end at about Y = 0 and need level ground.
- GLB: core glTF 2.0, one buffer, no extensions, no external URIs, byte-identical for identical input. Mask colours are exported as custom attribute `_AFMASK` (UNSIGNED_BYTE normalized VEC4) so generic viewers do not tint the surface.
- Delivered form: `runtime/tools/optimize.mjs` may derive a smaller package from a finished one for games to load. The store, descriptors, revisions and hashes above do not change. Its manifest has `packageVersion` 2, names the manifest it was made from, and lists every replaced or omitted file with the SHA-256 of the original, its own size and SHA-256 and the measured error. Only there may a GLB use extensions, exactly `KHR_meshopt_compression` and `KHR_mesh_quantization`. Names, materials, masks, tints and triangles stay exact; `TEXCOORD_0` is left out, and named per file, where the runtime does not read it (every material but `af-structure`); positions lie on one grid for the whole asset (1/256 m for land, 1/4096 m for objects), so shared borders stay closed. The path-traced reference and all producers read the original.
- Node names `<assetId>/<part>/lod<N>`; tile parts are `tile_<ix>_<iz>`. Border vertices are locked across LODs. Every LOD records `geometricErrorMetres` as a measured maximum deviation from LOD0.

## Material contract

`materials.json` lists for every material `name`, `tileMetres`, `resolution`, `texelsPerMetre`, `maps` and `scalars`. Maps are 8-bit PNG: `baseColor` (sRGB), `normal` (linear, OpenGL +Y), `orm` (linear; R occlusion, G roughness, B metalness), `height` (16-bit grayscale, linear, with `heightMetres`). All tile seamlessly. Albedo and roughness ranges are recorded with a citation or marked as an artistic estimate.

AF-MATERIAL-002 has its own `materials.json`: per surface `surfaceIndex`, `piecesPerTile` and the maps `baseColor`, `normal`, `orm` and `paint` (linear; how long paint holds at that point). It has no height map. A scene with structures depends on both material assets.

## Scene descriptor

`scenes/<sceneId>.layout.json` is the reviewed source: instances, cameras, lighting and LOD policy naming assets by ID only. The composer resolves it against exact built revisions into the immutable scene descriptor, which is generated output. An instance `node` is `<assetId>/<part>`; the LOD policy selects `lod<N>`.

Instances reference assetId, revision, contentSha256, node and LOD policy with a column-major 4×4 matrix. Cameras carry `id`, `position`, `target`, `verticalFovDegrees`, `near`, `far`. The eight camera IDs are those in [greenland-fjord](../docs/greenland-fjord.md). Lighting profiles carry sun azimuth/elevation (degrees; azimuth clockwise from −Z, seen from above), sun colour (linear RGB) and illuminance (lux), sky recipe, haze and exposure (EV100).

## Stages

Descriptors never declare their own stage: a `stage` other than `DEV` without a matching receipt is rejected. Resolution takes an explicit asset ID, revision and stage plus the build kind (`isolated` or `release`). `release` accepts PRD only. No PRD authority exists, so every PRD resolution and every PRD receipt fails closed. There is no `latest`, fallback or directory scan.

## Evidence

Reports distinguish measured from estimated values and record the exact commit, toolchain and command.
