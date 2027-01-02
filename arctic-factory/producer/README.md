# producer

Offline terrain, material, Blender and optimization tools.

Follow [Factory instructions](../AGENTS.md) and [roadmap](../docs/roadmap.md).

## Terrain, glacier, sea ice and LOD (AF-PROD, AF-LOD)

```
python -m af_producer build --profile fixture|full --seed N --out DIR [--asset AF-TERRAIN-001]
python -m af_producer verify --out DIR
python -m unittest af_producer.tests.test_producer
blender -b --factory-startup -P af_producer/blender_inspect.py -- --in DIR --out RENDERS [--lod 0|1|2|mixed] [--views overview,front]
```

Run these from `producer/`. The build needs only NumPy and refuses an `--out` inside the repository. The landscape is original synthetic relief, not surveyed geography.

| Module | Role |
| --- | --- |
| `fields.py`, `erosion.py` | Seeded noise, grids, drainage, incision, glacial carving, debris cones, gullies |
| `terrain.py` | `build_terrain(profile, seed)`, `Terrain.heightAt(x, z)`, `centreline(z)` |
| `glacier.py`, `seaice.py` | Calving front and tongue; closed floes, icebergs, brash and their placements |
| `lod.py` | `GridLod`: adaptive levels with locked borders; exact vertex-to-surface error |
| `shore.py` | Refined foreshore near the landings, broken stones |
| `ledges.py` | Broken steps of bedrock along the water of the outer coast |
| `mesh.py`, `glb.py` | `Mesh`, `write_glb`, `read_glb`, `validate` |
| `build.py` | `build(profile, seed, out, assets)`: the three assets side by side, each from the cache if nothing changed, timings |
| `asset_terrain.py`, `asset_glacier.py`, `asset_seaice.py` | Meshes, levels and metadata of one asset each |
| `emit.py` | What they share: writing GLB and JSON, clocks, work in forked processes |
| `cache.py` | Content-addressed store of finished steps; used when `AF_CACHE` names a directory, as [`build_landscape.py`](../scenes/README.md#side-by-side-and-only-what-changed) does |

For PRG-11 streaming experiments, pass `--split-terrain-tiles` to the build command, using a fresh output directory. Terrain exports one GLB per tile and LOD (144 tiles × 3 levels = 432 files), with the same positions, indices, normals, masks and measured errors as the bundled export. The composer records each node's actual file path and creates a new content-addressed asset revision with the layout in producer provenance. Blender inspection, clearance checks and the provisional runtime package builder recognize both layouts. The default bundled export is unchanged; glacier and sea ice remain bundled. The runtime still loads eagerly until its streaming landscape adapter is activated. No old asset revisions are replaced.

Each asset gets one folder with `<name>-lod0.glb` to `-lod2.glb` and a JSON file (`terrain.json`, `glacier.json`, `seaice.json`); the terrain adds `snow.png` and `ground.png`. `timings.json` holds measured stage times and peak RSS; it is the only output that differs between runs.

- **Terrain:** 12 x 12 tiles of 1 km, cut from a 3.9 m working grid. Triangles concentrate on cliffs near the channel; ground that cannot be seen from the water is coarser. Ledges are shifted sideways, so `heightAt` undoes that shift and is approximate under overhangs. The outer edges are open.
- **Borders:** all levels of a tile share its LOD0 border vertices, normals and masks. Any mix of levels closes without skirts.
- **LOD error:** `geometricErrorMetres` is the largest exact distance from an LOD0 vertex, boulders included, to the triangles of the coarser surface, per tile. Terrain measures against the owning tile's triangles only, including the search for the pruning upper bound, so neighbouring LOD choices cannot hide its error. The glacier retains whole-surface measurement for overlapping front shells. Sea-ice parts are measured independently.
- **Rock structure:** bed thickness, dip, faults and lateral pinch-out all vary, and chutes cut through the ledges. `fields.facets` breaks faces into blocks with sharp joints and drops stones of 15 to 34 m spacing on the aprons. The 3.9 m grid cannot hold smaller blocks; the runtime material adds them.
- **Cliffs:** on a 7.8 m grid, `_cliffs` lets water and frost cut the walls back. Hard beds hold slopes of about 70 degrees, soft beds weather to benches, and drainage cuts chutes between buttresses, which end in debris cones at the water. Ground within about 150 m of a gentle shore is left alone, so landings and settlements keep their heights. Inside the fjord the lower walls also step back and forth along the shore (coves, headlands, clefts), and scree lies only in separate heaps, with rock between them down to the water.
- **Creases:** `mesh.creases` gives a vertex one normal per face group where rock turns by more than 40, 50 or 60 degrees (LOD0, 1, 2). Without it broken rock looks like wax. Beyond 900 to 1600 m from the fjord axis the angle grows by 25 degrees, which leaves fewer doubled vertices where nobody comes close. On the foreshore it is 36 degrees, because its blocks are flatter. Rims of tiles keep single normals, and every face of a stone has its own. Positions do not change.
- **Measured against real land:** smoothed to 30 m, the relief was compared with four Copernicus DEM tiles of Greenland fjords. Ours is steeper (median 49 degrees near the sea against 16 to 37), a chosen drama; relief at 60 to 240 m is at least as strong as in nature. What was missing lay below the 30 m that this data can show. No elevation data is in the product.
- **High relief:** above 130 m, fading in up to 330 m, wall drainage cuts branching couloirs between buttresses, single horns lose their tips and one broken massif closes the valley head. Ground below 130 m does not change with this step.
- **Snow map:** `snow.png` is one snow field for the whole terrain, 3.9 m a texel, 0.5 at the edge of the cover. It holds snow on ledges and gentle ground, lets it slide off steep faces into gullies, couloirs and cones, and lets wind from -X scour crests and fill lee sides. `ground.png` is the height under it. `snowMap` in `terrain.json` gives the scale. No level of detail affects either. Both files total 9 MB; `snow.png` is 16-bit grey with an empty low byte.
- **LOD0 budget:** detail is weighted towards ground below about 260 m beside the channel. The full profile's GLBs total about 160 MB, 88 MB of them terrain LOD0 with 2.1 million triangles and 1.9 million vertices.
- **Foreshore:** within 115 m of the first three shore landings LOD0 becomes ice-worn, jointed rock, fading out at 175 m. New vertices follow the curve between their neighbours' normals, `Shore.relief` adds whalebacks and joint-bounded blocks, and edges split (down to about 0.4 m) only where a straight edge would miss that relief by more than some 20 cm. The rule sees nothing but an edge's two ends, and coarser levels split only the shared border edges, so any mix still closes. Where the relief would fold or stretch the surface, `settle` evens it out on the welded LOD0 mesh before any tile looks it up. Stones of 0.4 to 7.5 m are the solids between 9 to 18 random planes, with sharp edges and 18 to 60 triangles, merged into the LOD0 tile meshes; near the landings they gather in hollows and beside larger ones. `heightAt` and the anchors ignore both. The places in `shore.COAST` on the outer coast, where Arctic Rescue is played, get the same relief with edges about twice as long, larger steps in the rock and a third of the stones, which are larger; the level ground round `shore.YARD`, where AF-LANDSCAPE-005 has its station, keeps its level, but the slope below it is broken like the rest. After a change here build AF-LANDSCAPE-002 and -005: the clearance check says which stone or house needs another `lift`.
- **Settlement:** AF-LANDSCAPE-002 and -005 stand on this relief. After any change to `Shore.relief`, build both, which checks their clearances.
- **Steps at the water:** `ledges.steps` lays closed runs of blocks against the outer coast, cut by beds and joints, with their own hard edges. `ledges.covered` keeps the ground behind them coarse, so LOD0 gets no larger. They change the ground under loose stones: the clearance check names those that need another place or `lift`.
- **Terrain masks:** R is a coarse snow cover for tools and boulder placement; the runtime draws the snow map. A is 0 on rock and scree and 0.4 on the crusted plateau ice cap.
- **Glacier front:** the first 270 m behind the calving front, and the front itself, are solid ice from `icefront.py`: crevasses divide it into towers that settle, tip, lean and calve for themselves, and their faces break in two sizes along `fracture.Breaks`. `glacier.front_blocks` makes two closed shells per tile column on a 1.1 m lattice (1.5 m further back), on up to four processes with the same result for any number. LOD1 and LOD2 are decimated from LOD0, so a crevasse stays where it is. The parametric sheet lies some 40 m lower there, smooth and hidden, and comes up behind it. `blocks` in `glacier.json` counts the shells.
- **Glacier tongue:** fracture spacing of the sheet is uneven and rows are staggered, grid samples crowd onto crevasse walls, and conchoidal breaks are solid 3D fields pushed along the normal. Snow is a body that levels hollows, not only a mask.
- **Fracture (`fracture.py`):** `Breaks` divides space into irregular blocks and drops those whose middle lies outside an envelope; what is left ends in flat faces and sharp edges. `contour` meshes a field by dual contouring and keeps those edges, `decimate` merges what lies flat with quadric errors and stays closed and manifold, `shade` splits normals at edges over 38 degrees, `openness` gives occlusion at two reaches, `farthest` measures LOD errors exactly. NumPy only. Shells are closed by position; vertices are doubled where normals differ.
- **Glacier masks:** A is the relative path of light in the ice: about 0.4 on weathered crust, up to 1 in fresh breaks and deep crevasses, below 0.3 on debris. G comes from how enclosed the final shape is, plus the depth of the crevasses. Moraines are separate ribbons along the flow with low snow (R) and darkened occlusion (G).
- **Floes:** one closed solid each (`floes.py`): angular plates with matching jagged joints, frozen into a thinner sheet whose foot reaches out under water, edges broken into blocks and undercut at the water line, tilted ridge blocks, rafted plates, and a snow cover with depth that drifts in the lee of ridges and rounds over the edges. Freeboards and ridge heights are artistic estimates.
- **Icebergs (`bergs.py`):** `iceberg_14` tabular, `_15` pinnacled, `_16` tilted, `_25` blocky, `_26` wedge, `_27` drydock, `_28` arched, `_29` rolled and melt-rounded, `_30` with several towers, and `growler_17` to `_20`; `brash_10` to `_13` come from the same code. Fresh kinds keep broken faces, old ones have melt channels and former waterlines. All have 87% of the volume under water. `raft_21` to `_24` are patches of loose brash in one mesh.
- **The front around the shore of Last Ice (`game_front.py`):** the calving front of AF-GLACIER-001 (`icefront.py`) at a third of its size, closed at the back, never past the wall that the game's rules know and with the ledges and the cave mouth left free. Plain geometry, no pictures: the game draws it with its own ice. `python -m af_producer.game_front --out FILE.glb`, then put the file in `games/last-ice/public/ice/`, its hash in `games/last-ice/public/CREDITS.md`, and run `node tools/assets/catalogue.mjs write`.
- **The glacier of Ice Race (`game_front_race.py`):** the same towers along the 133 m of shore that the course through the pack ice passes, laid out straight; the game bends them along its shore. `front-0` and `front-1` are what comes down during a race, `scar-0` and `scar-1` the fresh breaks behind them, `stay` the rest, with the snow on top. Length and parts are numbers of the game's rules, and its test `ice` compares them and looks for gaps. `python -m af_producer.game_front_race --out games/ice-race/public/ice/glacier-wall.glb` takes four minutes; the hash goes in `LISTED` of [`release_guard.py`](../tests/release_guard.py).
- **The harbour of Last Ice as its rules know it (`game_harbour.py`):** the height of the ground of AF-LANDSCAPE-008 on a grid of one metre, and boxes for its quays, ships, houses and cargo, measured from the exported meshes. Numbers only, no meshes or pictures. `python3 arctic-factory/producer/af_producer/game_harbour.py STORE games/last-ice/src/sim/harbour-shape.json`, with the `store` of a full build of that scene; the hash goes in `LISTED` of [`release_guard.py`](../tests/release_guard.py).
- **Ice in single files (`game_ice.py`):** the iceberg and the five floes that games load as GLB, and small broken pieces as a TypeScript module (`--pieces`), as are the icebergs on the horizon of Arctic Leap (`--far`, from `bergs.py`). The floes are fitted to the waterline, bounds and walkable outline that Arctic Leap's rules were measured on; its tests `floe-shapes` and `climb` decide whether a new floe may replace an old one. Runs in Blender; hashes go in the [register](../../games/arctic-leap/docs/owner-approved-models.md).
- **Sea ice masks:** B above 0.25 on level ice marks slush hollows; A rises from 0.2 under snow to 0.9 in the submerged foot, which the water uses to tell ice from rock.
- **Drift:** `concentration` sets patches, streaks, shore belts and the melange at the front. Large ice stands at fixed `SITES`. An occupancy grid of `outlineMetres` (48 directions, +X towards +Z) keeps pieces apart.
- **Floe placement:** rotate by yaw about +Y, scale uniformly, then translate to (x, 0, z). No floe enters the 85 m either side of the centreline.
- **Reproducibility:** repeated runs give identical bytes with the same NumPy build on the same machine. NumPy 2.5.3 and Blender's 1.26.4 do not match each other, so pin the interpreter that makes a revision.

## Path-traced pictures of a whole scene

```
blender -b --factory-startup -P af_producer/blender_scene.py -- --package PACKAGE --out DIR [--quality preview|inspection|full]
    [--cases camera:profile,...] [--cameras a,b] [--profiles a,b] [--size 1280x720] [--samples N] [--threads N] [--seed N] [--clay] [--meter] [--save-blend FILE]
```

Cycles on the CPU draws the same package as [the viewer](../runtime/README.md), with the same cameras, sun, exposure and AgX, always at the finest level of detail. It checks every file against its descriptor and needs no graphics card or network. `renders.json` holds the settings, seconds per picture, peak memory and hashes.

| Module | Role |
| --- | --- |
| `blender_scene.py` | Package to Blender scene, quality profiles, pictures and report |
| `blender_scene_materials.py` | The contract's materials, water, sky and haze as Cycles nodes |
| `scene_light.py` | A lighting profile in numbers; repeats the recipes of `runtime/src/lighting.js`, which a test compares |

- **Differences from the viewer:** the clear and golden skies are Blender's model of scattering in air, scaled to the same light on level ground, so colours near a low sun differ. Occlusion maps are not used, because the light itself is traced. Weathering of structures is simpler: no runs, rust or tide marks, and no rooms behind windows.
- **Exposure:** fixed by the lighting profile, so that pictures can be compared. With `--meter` the camera measures each view first and brightens a shaded one, or darkens a bright one, part of the way; `renders.json` names the stops.
- **Not in it:** caustics, snow sparkle, and light scattered inside a volume. Haze is a tint by distance.
- **Measured** on 4 CPUs with other work running: the fjord loads in 6 s and takes 60 to 105 s a picture at 640x360 and 24 samples; the office 25 to 33 s. The `full` profile has not been timed.

### AFR-23: imported shading normals

The Cycles scene and single-part importers share `blender_mesh`. Enable smooth face shading before applying the transformed GLB vertex normals. Hard edges remain controlled by the producer's explicitly split vertices; there is no vertex welding, geometry modification or runtime material change.

Run the small CPU-only import regression from `producer/`:

```sh
blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_scene_import.py
```

For visual validation, use the existing `scenes/review_landscape.py` before/after loop on the same package and camera/light cases, including the fjord and office. Inspect curved surfaces, terrain tile borders, sharp architectural edges and glazing frames in the original PNGs; compare with the unchanged software WebGPU image. This regression checks mesh import, not photographic quality. Keep all full capture sets outside Git and record their hashes. No new visual baseline is claimed by this change until that comparison is executed.

### AFR-23: backed glazing material conversion

The packed structure tint is sRGB. Cycles uses the piecewise sRGB transfer function rather than a gamma-2.2 approximation. Architectural panes use the existing runtime glazing classification (pane width, no-room sentinel, signal colour and blind threshold), a neutral backing for clear panes, dielectric IOR 1.5 and view-dependent four-interface attenuation. Signal emission retains its encoded colour; other lights remain warm. These are backed surfaces, not transparent solids: real room geometry, thickness, frost and refraction are not reconstructed by this change. Cycles traces front-surface reflections and indirect light; the backing remains an approximation of the runtime material.

Run the graph smoke test from `producer/`:

```sh
blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_glazing.py
```

Compare the same package and settings before/after with `review_landscape.py --scene AF-LANDSCAPE-006 --cases office-front:clear-daylight,office-entry:neutral-overcast --quality inspection` and a new external output directory for each run. Also examine a ship bridge and coloured navigation lamps. Do not equate this optical approximation or a passing graph test with verified photographic improvement; inspect original paired PNGs first.

### AFR-23: camera-only atmospheric haze

The distance-based haze group is a photographic approximation, not a physical volume. Apply its emission/attenuation mixture only to Cycles camera rays. Diffuse, glossy, transmission and shadow rays retain the original material shader; in particular the sea shader's shadow-ray treatment is no longer mixed with atmospheric emission. Clamp the altitude used for atmospheric density at sea level, avoiding unphysical exponential growth on submerged geometry. The approximation does not account for atmospheric scattering along reflected or refracted paths, and no new volumetric transport is introduced.

From `producer/`, run:

```sh
blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_haze.py
```

For visual review, capture matched fjord and office scenes with the existing paired review loop under overcast and clear daylight; inspect distant mountains, foreground contact shadows, shaded architecture, reflections and submerged objects. Keep the same package, camera, light, resolution and Cycles quality settings across revisions. The graph regression checks the camera-ray gate, not rendered illumination or photographic quality.

### AFR-23: structural metallic surfaces and snow cover

The CPU Cycles material converter consumes the existing ORM metalness channel for exposed galvanized metal and brushed stainless steel, retaining the runtime's respective 0.8 and 1.0 material factors. Dirt reduces exposed metalness and increases roughness. Painted steel, coated aluminium and other dielectric surfaces remain non-metallic. Settled snow mixes a separate non-metallic, subsurface-scattering material closure with the substrate, rather than interpolating a single metallic BSDF or borrowing its normal map. Snow uses its own height-derived normal on level surfaces and fine granular relief on inclined surfaces.

From `producer/`, run:

```sh
blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_metal_snow.py
```

Compare original paired images of the same office and maritime packages using identical cameras, lighting, quality settings and resolution. Inspect exposed stainless railings, galvanized metal, painted or coated aluminium and partially snow-covered surfaces. The graph regression checks the material separation and ORM wiring; it does not establish photographic acceptance or CPU render performance.

### AFR-23: closed CPU water absorption medium

The shared Cycles sea builder uses a closed, consistently outward-facing water boundary instead of one open quad. It preserves the sea-level surface and its 40 km half-extent, adding only distant sides and an artificial bottom 4 km below sea level. The existing water material, absorption coefficients, wave shading and shadow-ray approximation remain unchanged. The closure is a numerical rendering boundary, not measured bathymetry. Actual terrain and submerged asset geometry still come from the scene package. Whole-scene render receipts record these water bounds.

From `producer/`, run:

```sh
blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_water_volume.py
```

Compare original paired fjord, harbour and iceberg images using identical packages, cameras, lighting, quality and resolution. Inspect submerged geometry, waterline colour, distant reflections and grazing-angle boundaries; include a submerged camera if available. The topology regression checks a closed, outward-oriented mesh and its volume, not optical accuracy. The water still approximates backscatter at its surface and does not model volumetric scattering or refractive caustics.

### AFR-23: coupled CPU water dielectric optics

The Cycles water surface uses a single GGX glass closure with IOR 1.333, sharing the existing wave normal and a roughness range of 0.012–0.06 between slick and rippled water. This couples reflection and refraction and supports total internal reflection on submerged paths. The old 45% diffuse backscatter approximation is replaced by a 5% front-face proxy; this is an artistic choice, not a measured scattering coefficient. Shadow rays retain a straight-through transparent approximation with neutral normal-incidence Fresnel transmission; the existing volume absorption coefficients are unchanged. Refractive caustics remain outside the reference renderer's current scope; optional homogeneous volumetric scattering is described below.

From `producer/`, run:

```sh
blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_water_optics.py
```

Compare original paired fjord, harbour, coastal ice and waterline images at identical package revisions, cameras, lights, resolution and quality. Include near-normal and grazing views; where a submerged camera exists, inspect the transition to total internal reflection. Check dark water and shallow submerged geometry before accepting the reduced diffuse proxy. The graph regression checks the dielectric and absorption configuration, not actual optical accuracy or photographic improvement.

### AFR-23: experimental homogeneous water scattering (CPU)

The default `--water-scattering 0` preserves the absorption-only volume and 5% surface backscatter proxy. To experiment with in-water scattering, pass `--water-scattering 0.02` (inverse metres, allowed range 0–1) to `blender_scene.py` or `scenes/review_landscape.py`. A positive coefficient adds neutral volume scattering to the existing spectral absorption, removes the surface diffuse proxy to avoid double counting, and enables at most two volume bounces. The provisional forward-scattering anisotropy is 0.8. The closed sea volume, neutral shadow approximation, geometry and runtime remain unchanged.

The coefficient and phase parameter are experimental, not measurements of Arctic waters. The medium is homogeneous; no particulate distribution, depth stratification, physical caustics or validated underwater light shafts are implied. The default remains appropriate for fast reference work until quality and CPU cost are measured.

Use the same package and camera/light cases with the default and 0.02 per metre, then try 0.1 per metre as a sensitivity check. Keep resolution, seed, thread budget and quality fixed. Use separate output folders. For a fixed coefficient, the review loop supports before/after source comparisons; changing the coefficient deliberately makes Cycles pixel-difference metrics incompatible, so inspect the two original captures directly. Receipts record scattering density, anisotropy and volume-bounce budget; the Cycles cache and comparison settings include the coefficient.

Run the water optics graph test above and `python -m unittest af_producer.tests.test_render_quality` from producer/. Also compare render times and peak RSS at matching settings before enabling scattering in routine reviews.

## Structures

**AFR-17 — fictional station interior proxies (DEV):** `structures/interior_proxy.py` replaces
a uniform side-window pane with a seeded vertex-tint and emission field using the existing glass
surface. It suggests a shadowed reveal, ceiling illumination and low furnishings without adding
room geometry, transparent glass, light sources, collision or claims about a real building's
interior. LOD0 uses 72 triangles per pane; LOD1 uses two; LOD2 remains unchanged. The pane outline
and plane do not change. This is a fixed-view colour approximation, not real parallax or a
substitute for accessible furnished rooms. The existing entrance door pane remains unchanged.

For matched visual review, use `preview_structures.py` on `module_red` and `module_ground`
at the baseline and candidate revisions, with identical views, light, resolution and backend;
also use the existing CPU Cycles part renderer. Inspect originals at close range and at the
LOD transition. Compare the day/unlit and lit windows against licensed photographs of fictional
design analogues (not evidence of an actual station's interior). Keep this separate from
glazing transmission work (AFR-01) and lighting (AFR-03).

**Furnished cutaway (AFR-17):** the original fictional `afr_office_cutaway` part in
`AF-OFFICE-001` uses the existing declarative structure system. Its definition configures
a floor, two walls and a partial ceiling with a desk, supported chair, filled bookshelf and
visible ceiling fixture. The four furniture component types have bounded dimensions and
configurable finishes; furniture rests at floor level, the fixture fits under the ceiling,
and indoor geometry is generated without snow. No game places this cutaway. The diffuser
uses the existing emissive glass convention; it does not illuminate the room physically.
Materials are existing Factory surfaces, not yet calibrated indoor finishes.

From `producer/`, run:

```sh
python -m unittest af_producer.tests.test_definitions.InteriorCutawayTest
python ../scenes/preview_structures.py --out /tmp/afr17-office-preview --part afr_office_cutaway --views front34,near
python ../scenes/preview_structures.py --out /tmp/afr17-office-cycles --part afr_office_cutaway --views front34,near --package-only
blender -b --factory-startup -P af_producer/blender_scene.py -- --package /tmp/afr17-office-cycles/package --out /tmp/afr17-office-renders --quality inspection
```

These are review commands, not a record of execution. This is a new fictional part with no
previous geometry to compare; preserve its first actual originals as the baseline for later
revisions. Match the camera, lighting and backend when comparing future captures.
The cutaway is not an exact interior of the Aguilonius office.

**Furnished dwelling (AFR-17):** `afr_residential_cutaway` in `AF-HOUSE-002` adds
a fictional bedroom, lounge, dining area and kitchen cabinetry using the same declarative
cutaway generator. New configurable component types are `interior-bed`, `interior-sofa`,
`interior-table`, `interior-cabinet` and `interior-partition`. The latter supports an
open doorway or a solid divider; it does not implement a moving door or collision.
The design reuses the chair and visible ceiling fixture from the office cutaway.
Furniture dimensions, finishes and positions are defined in YAML; small accessories
are simplified at distant LODs. Existing building shells and game placements are untouched.

Review the first original renders of the new dwelling with the same commands above,
substituting `afr_residential_cutaway` for `afr_office_cutaway` and fresh output directories.
Run `python -m unittest af_producer.tests.test_definitions.ResidentialCutawayTest` from
`producer/`. No original render, photographic comparison or full test execution has
been verified in the connector-only submission; this is a fictional DEV experiment.

**Technical interiors (AFR-17):** two original fictional inspection parts extend the same
cutaway generator: `AF-STATION-002/afr_research_cutaway` and
`AF-INDUSTRY-001/afr_workshop_cutaway`. Four new component types support adjustable
dimensions, materials and equipment details: `interior-lab-bench`,
`interior-equipment-rack`, `interior-lockers` and `interior-workbench`.
Laboratory instruments, rack indicators, locker handles and workshop tool silhouettes
are visual geometry, not functional equipment. Rack indicators have a configurable
on/off state; no electronics or physical lighting is simulated. The example workshop
uses unlit rack indicators and a concrete floor, while the research cutaway uses
a clean floor and lit indicators. All geometry remains indoor, snow-free and CPU-compatible.
No existing building or game placement is modified.

From `producer/`, run:

```sh
python -m unittest af_producer.tests.test_definitions.TechnicalCutawayTest
python ../scenes/preview_structures.py --out /tmp/afr17-technical-review --part afr_research_cutaway --part afr_workshop_cutaway --views front34,near
```

Preserve the first real captures as baselines, with exact asset revision, camera, lighting
and backend recorded; compare later iterations using the same settings. Use the existing
CPU Cycles package review route above as well. These commands have not been executed
in this connector-only submission; no photographic improvement is certified.

**Interior finishing (AFR-17):** the shared cutaway generator uses staggered timber
board courses at LOD0, with 2 mm joints, subtle deterministic board tint variation
and independent texture phase. `parameters.board_width` defaults to 0.19 m; set it
to 0 for a continuous slab or choose 0.12–0.32 m. Non-timber floors and distant LODs
retain the continuous slab. Chamfered desk, table and cabinet tops and upholstery
edges preserve furniture dimensions and use the existing material pipeline. Painted
walls reuse the satin facade-coating surface, and cabinet hardware uses the
brushed-stainless surface; the new `hardware` material slot is configurable.
Existing upholstery remains a moulded-surface approximation, not a dedicated fabric
shader. No new texture atlas or GPU production dependency is introduced.

From `producer/`, run:

```sh
python -m unittest af_producer.tests.test_definitions.InteriorFinishingTest
python ../scenes/preview_structures.py --out /tmp/afr17-finish-review --part afr_office_cutaway --part afr_residential_cutaway --views front34,near
```

Compare against the previous merged revision using identical camera, resolution,
lighting, LOD and backend; inspect board joints, material scale, edge highlights
and any repetition in the original PNGs. Also inspect the technical cutaways for
unwanted changes to non-timber flooring. This submission contains no verified
original capture or photographic comparison; tests have been added but not run.

**Interior photographic illumination (AFR-17):** ceiling fixtures now expose
`candela`, `light_colour`, `beam` (half-angle in degrees), `reach` and the existing
`lit` flag. The optional structure preview flag `--interior-lights` converts
enabled fixture definitions into instance-local photographic spotlight metadata,
anchored 75 mm below the ceiling. The shared AFR-03 scene composer and renderers
own the transform, exposure and actual illumination; this requires their
declarative light contract from #1507. An explicit error is emitted before building
if the layout schema does not yet support it. Day profiles remain unchanged;
the shared contract activates lights only for twilight/night. No game lights,
new renderer or GPU production dependency is introduced. Shaped cutaways are
refused until their light anchors can be transformed consistently.

From `producer/`, after #1507 is merged, compare the same part with and without
the preview flag:

```sh
python ../scenes/preview_structures.py --out /tmp/afr17-night-off --part afr_office_cutaway --views front34,near --light polar-night --lod 0
python ../scenes/preview_structures.py --out /tmp/afr17-night-on --part afr_office_cutaway --views front34,near --light polar-night --lod 0 --interior-lights
python ../scenes/preview_structures.py --out /tmp/afr17-day --part afr_office_cutaway --views front34,near --light clear-daylight --lod 0 --interior-lights
```

The off comparison suppresses local spotlights but deliberately keeps the visible
diffuser geometry and emission identical; a fully unpowered fixture is defined
with `lit: false`. Use matching CPU Cycles packages with `--package-only` for the
same cases. Record exact revision, exposure, backend, and original receipts.
Compare worktop lighting, spill, contact shadows and clipping; the open cutaway
does not represent a sealed room and no physical daylight transmission or
additional local shadow maps have been implemented here. Light intensity values
are initial review settings, not measured luminaire calibration.
Run the adapter tests from the Factory root:
`python -m unittest discover -s scenes/tests -p test_interior_light_plan.py`.
No integrated render or photographic comparison is certified by this change.

Residential extension: the same proxy is used for rectangular LOD0 windows of lived-in
fictional houses when curtains are not fully closed. A 5-by-5 vertex grid adds depth cues
with at most 32 pane triangles, preserves the existing palette and scales emission by the
window's illumination weight. Foreground curtains, candles, plants and trim remain unchanged;
closed curtains, unoccupied rooms, arched windows and distant LODs retain their existing path.
Use the same matched preview and Cycles comparison with `greenland_small_red` and
`greenland_small_yellow` at both revisions. The proxy is not a reconstruction of actual interiors.

Regression: `python -m unittest af_producer.tests.test_items.InteriorProxyTest` from
`producer/`. At submission, the connector-only session could not execute Blender,
software WebGPU, the full checkout or the new tests. No baseline/candidate PNGs or
photographic improvement have been verified; the change is an unqualified DEV experiment.


```
python -m af_producer.structures --profile fixture|full --out DIR [--asset AF-SHIP-001] [--part trawler]
python -m af_producer.structures.textures --profile fixture|full --out DIR
python -m unittest af_producer.tests.test_structures af_producer.tests.test_items af_producer.tests.test_definitions
python -m af_producer.structures.definitions list | check [--levels] | show ID | dependents ID | generators
python -m af_producer.structures.items [--use racing] [--family boulder] [--families]
python ../scenes/preview_structures.py --out DIR --part trawler [--views front34,near] [--light golden-hour]
python ../scenes/preview_structures.py --out DIR --part AF-COURSE-001 --together 8
blender -b --python-exit-code 1 -P af_producer/structures/blender_parts.py -- --help   # path-traced pictures of single parts
```

| Module | Role |
| --- | --- |
| `structures/kit.py` | `Kit`: boxes, pipes, lofts, roofs and frames with UVs in metres, surface, paint and wear |
| `structures/houses.py`, `houses_snow.py`, `houses_things.py` | What wooden houses are made of, the church and the hut; roof snow, drifts and paths; what hangs on or stands by a house |
| `structures/generators/house.py`, `components/house_assemblies.py` | The generator of the houses in `definitions/structures/buildings/houses`; verandas, porticos, stairs, piles and quays sized from the house |
| `structures/ships.py`, `ships_hull.py`, `ships_details.py` | Vessels; hulls; ice, lettering, lights and deck gear |
| `structures/props.py`, `harbour.py` | Small scenery and jetties; quay wall, pontoon, light, signs, race gantry, moorings and shared harbour details |
| `structures/platforms.py`, `ground.py` | Platforms; rock fills. One function per part, listed in `PARTS` |
| `structures/landmark.py`, `landmark_green.py` | The head office with its cellar garage, car park, chargers and fence; hedges, spruces and beech |
| `structures/items.json`, `items.py` | The items made from families, and the command that lists them |
| `structures/families.py` | `@family`: one generator for a kind of object, with its options, and the paint colours |
| `structures/spruce.py` | `spruce_tree`: trunk, whorls of boughs, needle shoots and the snow lying on them, for every spruce |
| `structures/blender_parts.py` | Path-traces single parts, or the structures of a layout, with Blender on the CPU |
| `structures/rocks.py`, `icework.py`, `plants.py`, `camp.py`, `course.py`, `ruins.py`, `station.py`, `roads.py` | The families by theme |
| `structures/definitions.py`, `design.py`, `yaml_safe.py` | [YAML definitions](../docs/structure-definitions.md): reading and resolving them; what a generator declares and receives |
| `structures/generators/`, `components/` | Generators of definitions, one module a family, and components that several of them draw |
| `structures/defined.py` | Assets that definitions alone fill |
| `structures/shapes.py` | Broken rock, and uneven tubes for arches and trunks |
| `structures/broken.py` | Ice pieces and boulders as solids that break along planes, with all levels from one surface |
| `structures/build.py` | Levels of detail, baked occlusion, settled snow, measured errors, GLB and JSON |
| `structures/surfaces.py`, `textures.py`, `textures_recipes.py` | The surface order and the tile sets of AF-MATERIAL-002 |
| `structures/yard.py` | The review islet |

- **Add an item:** add an entry to `items.json`; no code is needed. `{"family": "boulder", "title": "Boulder", "size": 1.8, "variants": 3}` makes three boulders of different chance; `"each": {"colour": ["red", "blue"]}` makes one item for each value. `items --families` lists every family with its options and limits; anything outside them is refused.
- **Add a family:** write a function with `@family(title, uses, option=(low, high))` in the module of its theme. Every family must have an item, and a test draws it at both ends of every option.
- **Uses** (racing, platformer, puzzle and so on) say which kind of game an item suits. They only help to find items.
- **Names stay.** A scene places a part by its name, so do not rename an item in use. The name also seeds its shape.
- **Add a part** that is one of a kind: write `def name(k)`, add a `Part` to `PARTS`, and look at it with `preview_structures.py`, which renders single parts in the real runtime.
- **Levels:** a part function runs once per level and draws less when `k.detail` is 1 or 2. `k.rand(key)` depends on the key only, so the levels agree.
- **Snow, wetness and occlusion** are computed from the finished shape, not drawn by hand. Upright faces carry the height and the distance below the edge that drips on them instead, which the shader turns into damp, dirt, algae and runs.
- **Drifts** are modelled snow. They do not count in `groundFootprint`, by which a scene places a part, and have a short skirt for ground that falls away.
- **Known limits:** `platform_gravity` has about 258,000 triangles at LOD0, 3% over its budget. The icebreaker has about 264,500, 2% over. Platform legs end under water, not on the bed.

## Materials (AF-MATERIAL-001)

```
python -m af_producer.materials --profile fixture|full --seed N --out DIR
python -m unittest af_producer.tests.test_materials
blender -b --factory-startup -P af_producer/blender_materials_inspect.py -- --materials DIR --out RENDERS
```

Run these from `producer/`. The generator needs only NumPy and writes `materials.json` plus `baseColor`, `normal`, `orm` and `height` PNGs in one folder per material. The rock derives from a CC0 scan in `../sources/scans`; everything else is computed.

| Material | Tile | Full profile (1024 px) | Contents |
| --- | --- | --- | --- |
| af-rock | 12 m | 85 texels/m | Fractured gneiss from a scanned cliff; computed bands, lichen and iron staining |
| af-snow | 8 m | 128 texels/m | Wind-packed snow: soft lumps, crumbs, low carved noses, ripples |
| af-sea-ice | 10 m | 102 texels/m | Glossy windows, rime, refrozen cracks with white fracture planes, bubbles |
| af-glacial-ice | 12 m | 85 texels/m | Bubbly white and thin clear blue folia, melt scallops, dirt lines |

The fixture profile is 128 px and leaves out detail that size cannot hold.

- **Orientation:** image right is +U and image down is +V. Map U horizontally and V downwards on cliffs so strata lie flat. Snow wind blows towards +U.
- **Height:** metres = value / 65535 × `heightMetres`. Normals are derived from the same field at true scale, so do not apply displacement and the normal map together.
- **Scalars:** `scalarDocs` in `materials.json` explains every runtime value and says which are estimates.
- **Repetition:** a raw tile repeats visibly over large areas. `macroVariation` holds the runtime recipe (a second rotated sample plus low-frequency tint) that breaks it up.
- **Reproducibility:** the same seed, profile and interpreter give identical bytes. Between NumPy 2.5.3 and Blender's 1.26.4 a few values in a hundred thousand of the rock maps differ by 1, so revisions come from Blender's Python only.

Rock albedo, all roughness ranges and most scalars are artistic estimates. Citations for the rest are in `materials_data.py`.
