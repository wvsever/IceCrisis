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
| `shore.py` | Refined foreshore near the landings, angular boulders |
| `mesh.py`, `glb.py` | `Mesh`, `write_glb`, `read_glb`, `validate` |
| `build.py` | `build(profile, seed, out, assets)`, metadata, anchors, timings |

Each asset gets one folder with `<name>-lod0.glb` to `-lod2.glb` and a JSON file (`terrain.json`, `glacier.json`, `seaice.json`). `timings.json` holds measured stage times and peak RSS; it is the only output that differs between runs.

- **Terrain:** 12 x 12 tiles of 1 km, cut from a 3.9 m working grid. Triangles concentrate on cliffs near the channel; ground that cannot be seen from the water is coarser. Ledges are shifted sideways, so `heightAt` undoes that shift and is approximate under overhangs. The outer edges are open.
- **Borders:** all levels of a tile share its LOD0 border vertices, normals and masks. Any mix of levels closes without skirts.
- **LOD error:** `geometricErrorMetres` is the largest exact distance from an LOD0 vertex, boulders included, to the triangles of the coarser surface, per tile. Coarser levels also keep vertices where snow cover changes, so patches survive a switch. Ice parts are measured the same way.
- **Rock structure:** bed thickness, dip, faults and lateral pinch-out all vary, and chutes cut through the ledges. `fields.facets` breaks faces into blocks with sharp joints and drops stones of 15 to 34 m spacing on the aprons. The 3.9 m grid cannot hold smaller blocks; the runtime material adds them.
- **LOD0 budget:** detail is weighted towards ground below about 260 m beside the channel. The full profile's GLBs total 41.2 MB.
- **Foreshore:** within 115 m of the first three shore landings LOD0 is split to edges of about 1.9 m and broken into tilted blocks, fading out at 175 m. Coarser levels split only the shared border edges, so any mix still closes. Boulders of 0.4 to 7.5 m are closed 48-triangle solids merged into the LOD0 tile meshes, on shores, fans and scree. `heightAt` and the anchors ignore both.
- **Terrain masks:** A is 0 on rock and scree and 0.4 on the crusted plateau ice cap.
- **Glacier:** fracture spacing is uneven and rows are staggered; seracs tilt, lean or have collapsed, and the face carries flutes and fracture facets.
- **Glacier masks:** A is the relative path of light in the ice: about 0.4 on weathered crust, up to 1 in fresh breaks and deep crevasses, below 0.3 on debris. Moraines are separate ribbons along the flow with low snow (R) and darkened occlusion (G).
- **Floes:** angular plates with matching jagged joints, frozen into a thinner sheet whose foot reaches out under water, with tilted ridge blocks and rafted plates. Each is a closed shell; shells overlap instead of being merged. Freeboards and ridge heights are artistic estimates.
- **Icebergs:** `iceberg_14` tabular, `_15` pinnacled, `_16` tilted with old waterlines, and `growler_17` to `_20`, all in af-glacial-ice with 87% of the volume under water. `raft_21` to `_24` are patches of loose brash in one mesh.
- **Sea ice masks:** B above 0.25 on level ice marks slush hollows; A rises from 0.2 under snow to 0.9 in the submerged foot, which the water uses to tell ice from rock.
- **Drift:** `concentration` sets patches, streaks, shore belts and the melange at the front. Large ice stands at fixed `SITES`. An occupancy grid of `outlineMetres` (48 directions, +X towards +Z) keeps pieces apart.
- **Floe placement:** rotate by yaw about +Y, scale uniformly, then translate to (x, 0, z). No floe enters the 85 m either side of the centreline.
- **Reproducibility:** repeated runs give identical bytes with the same NumPy build on the same machine. NumPy 2.5.3 and Blender's 1.26.4 do not match each other, so pin the interpreter that makes a revision.

## Structures (AF-HOUSE-001, AF-PLATFORM-001, AF-SHIP-001, AF-PROP-001)

```
python -m af_producer.structures --profile fixture|full --out DIR [--asset AF-SHIP-001] [--part trawler]
python -m af_producer.structures.textures --profile fixture|full --out DIR
python -m unittest af_producer.tests.test_structures
python ../scenes/preview_structures.py --out DIR --part trawler [--views front34,near] [--light golden-hour]
```

| Module | Role |
| --- | --- |
| `structures/kit.py` | `Kit`: boxes, pipes, lofts, roofs and frames with UVs in metres, surface, paint and wear |
| `structures/houses.py`, `platforms.py`, `ships.py`, `ships_hull.py`, `props.py`, `ground.py` | One function per part, listed in `PARTS` |
| `structures/build.py` | Levels of detail, baked occlusion, settled snow, measured errors, GLB and JSON |
| `structures/surfaces.py`, `textures.py`, `textures_recipes.py` | The surface order and the tile sets of AF-MATERIAL-002 |
| `structures/yard.py` | The review islet |

- **Add a part:** write `def name(k)`, add a `Part` to `PARTS`, and look at it with `preview_structures.py`, which renders single parts in the real runtime.
- **Levels:** a part function runs once per level and draws less when `k.detail` is 1 or 2. `k.rand(key)` depends on the key only, so the levels agree.
- **Snow, wetness and occlusion** are computed from the finished shape, not drawn by hand.
- **Known limits:** `platform_gravity` has about 258,000 triangles at LOD0, 3% over its budget. Ships have no propellers. Platform legs end under water, not on the bed.

## Materials (AF-MATERIAL-001)

```
python -m af_producer.materials --profile fixture|full --seed N --out DIR
python -m unittest af_producer.tests.test_materials
blender -b --factory-startup -P af_producer/blender_materials_inspect.py -- --materials DIR --out RENDERS
```

Run these from `producer/`. The generator needs only NumPy and writes `materials.json` plus `baseColor`, `normal`, `orm` and `height` PNGs in one folder per material. All maps are original procedural work.

| Material | Tile | Full profile (1024 px) | Contents |
| --- | --- | --- | --- |
| af-rock | 12 m | 85 texels/m | Banded gneiss, jointed blocks, sparse lichen, iron staining |
| af-snow | 8 m | 128 texels/m | Wind-packed snow, low sastrugi, patchy ripples |
| af-sea-ice | 10 m | 102 texels/m | Frost patches, refrozen cracks, bubbles |
| af-glacial-ice | 12 m | 85 texels/m | Bubbly white and thin clear blue folia, melt scallops, dirt lines |

The fixture profile is 128 px and leaves out detail that size cannot hold.

- **Orientation:** image right is +U and image down is +V. Map U horizontally and V downwards on cliffs so strata lie flat. Snow wind blows towards +U.
- **Height:** metres = value / 65535 × `heightMetres`. Normals are derived from the same field at true scale, so do not apply displacement and the normal map together.
- **Scalars:** `scalarDocs` in `materials.json` explains every runtime value and says which are estimates.
- **Repetition:** a raw tile repeats visibly over large areas. `macroVariation` holds the runtime recipe (a second rotated sample plus low-frequency tint) that breaks it up.
- **Reproducibility:** the same seed and profile gave identical bytes under NumPy 2.5.3 and Blender's NumPy 1.26.4 on one x86-64 machine. Other zlib builds may compress the same pixels to different bytes.

Rock albedo, all roughness ranges and most scalars are artistic estimates. Citations for the rest are in `materials_data.py`.
