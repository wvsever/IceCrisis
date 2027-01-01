# scenes

Scene layouts and the composer (AF-COMP). Layouts are reviewed source; everything composed from them is generated output and stays outside the repository. Follow the [Factory instructions](../AGENTS.md), [interfaces](../contracts/INTERFACES.md) and [roadmap](../docs/roadmap.md).

| Path | Contents |
| --- | --- |
| AF-LANDSCAPE-001.layout.json | Tiles, floes, eight cameras, three lighting profiles, LOD policies, clearance anchors |
| AF-LANDSCAPE-002.layout.json | The same fjord with a settlement, harbour, ships and platforms; seven cameras and an afternoon light |
| AF-LANDSCAPE-006.layout.json | The head office with its car park on the frozen fjord, for Charge Rage; seven cameras |
| preview_structures.py | Renders single structure parts on a review islet, or with `--together 8` eight side by side |
| layout.schema.json | Structure of a layout. Unknown keys are refused. |
| af_scenes/ | Validation, composition and clearance check. Standard library only, except `check`, which needs NumPy |
| build_landscape.py | Checkout to runtime package in one command |
| tests/ | Unit tests on the fixture profile |

## Commands

Run from this directory. The canonical interpreter is the Python bundled with Blender 4.5.14 (`4.5/python/bin/python3.11`). `build_landscape.py` compares the interpreter's place and the SHA-256 of its executable and NumPy core with that release; the same version numbers from another build are reported as not canonical. Exit status is 0 for success, 1 for invalid input or a failed check, 2 for wrong usage.

```sh
python build_landscape.py --out DIR [--scene AF-LANDSCAPE-002] [--profile fixture|full] [--allow-dirty]
python -m unittest discover -t . -s tests
python -m af_scenes validate AF-LANDSCAPE-001.layout.json
python -m af_scenes compose --layout F --built DIR --materials DIR [--surfaces DIR] --commit SHA --store DIR [--profile fixture|full] [--registry FILE] [--dirty]
python -m af_scenes check --scene STORE/AF-LANDSCAPE-001/REVISION/descriptor.json --layout F --built DIR
```

`build_landscape.py` also needs `node`. It writes `built/`, `materials/`, `store/`, `registry.json`, `package/` and `build-report.json` with measured time per stage. It refuses a worktree with changes in arctic-factory/ unless `--allow-dirty` is given; the report and every descriptor then say so. The packaging step resolves the scene first and refuses any closure member that is revoked in `contracts/registry.json`.

## How a scene is composed

- **Assets:** counts, bounds and materials are read from the GLB files, and every hash is compared with the producer's metadata. Compose must run on the interpreter that built the geometry; another one is refused.
- **Revisions:** the same layout, build output, commit and interpreter give the same revisions. The commit is part of a revision, so a new commit gives new revisions even for identical geometry.
- **LOD:** a policy sets the error allowed in pixels and minimum distances. Switch distances are computed per part from its measured error.
- **Floes:** the explicit floes are placed first. Drift floes come from the producer, minus those that touch an explicit floe or a keep-out circle. A floe within 85 m of the channel centre stops the build.
- **Structures:** `y` is metres above the sea, `ground` for the highest ground under the part, or `beside` for the level of an earlier placement. Ground that rises more than `maxGroundRangeMetres` under a part stops the build. `fill` lays rock fill, 12 m deep, under a part on rough ground.
- **Clearance anchors:** each names a producer anchor; the composer writes its built position. The landings follow the terrain if it changes. The cameras do not.
- **Checks:** `check` tests cameras, channel, floe depth and the waterline view of the glacier against the LOD0 triangles. A ship must float clear of the ground, a platform must stand in water and neither may reach into the channel. Every foot of a land part must reach the ground or rock fill, which must not rise into it.

## Lighting

| Profile | Sun | Intent |
| --- | --- | --- |
| neutral-overcast | 215° / 32°, 12 klx | Inspection. Weak directional light and thin haze keep relief readable. |
| clear-daylight | 155° / 28°, 82 klx | Lights the glacier front and west wall, with the east wall partly in shade |
| golden-hour | 318° / 9°, 26 klx | Low sun behind the west wall |
| afternoon-daylight | 228° / 30°, 82 klx | AF-LANDSCAPE-002 only. Lights the settlement on the east shore |

Azimuth is clockwise from up-fjord. All values are artistic estimates, not measurements of a place, date or latitude.

## Limits

- Composition was reviewed on a software renderer only. There is no physical-GPU evidence and no independent review.
- No game adapter has been tested. Collision and navigation belong to the games.
- The fixture profile proves the pipeline, not the look: its terrain and front differ from the full build.
