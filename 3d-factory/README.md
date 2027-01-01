# 3D Factory

Makes characters, animals and carried objects for all games: meshes, rigs, clips, fur and their materials, with Blender and without outside images or models. The games measure in the clips how far a cycle carries a bear (`arctic-engine/creatures/gait.ts`), so a longer stride needs no change there.

The code came from `games/arctic-leap/factory/` with [AF-R01](../docs/programme/statements/AF-R01.md). Models, revisions and evidence of Arctic Leap stay in its folder.

```sh
npm --prefix 3d-factory install --ignore-scripts --no-audit --no-fund --package-lock=false
npm --prefix 3d-factory test
python3 3d-factory/produce.py --blender /verified/blender --out /output/produced --jobs 3
```

The pickup has its own script, `python3 3d-factory/producer/vehicle.py --out DIR`, which needs NumPy only, and so has the rally car of Bear Left Rally, `producer/rally_car.py`. Its driver is the adult bear: `producer/rally_bear.py` seats the registered model and writes the points to `producer/rally_bear.npz`; run it, with Pillow installed, only when that bear or its seat changes. The cub is `--asset polar-bear-young`: the same skin, coat, rig interface and names of clips as the adult (`polar-bear-cub`), drawn with other proportions by `reach_young` in `producer/bear_rig.py`. It waits, walks and runs in its own way: `idle_young`, `walk_young` and `bound` in `producer/bear_motion.py`.

To judge a model close up, without a graphics card:

```sh
blender -b --factory-startup -P 3d-factory/portrait.py -- --glb MODEL.glb --kind bear --out /output/portraits --views face,three --light golden
```

Cycles traces it on the CPU. The bear gets real hairs, grown from the hair data in the file that the games read too; the pickup stands on its wheels, in a colour of the game, with snow on it. `--denoise 0` to `1` says how much of the cleaned picture is mixed in; the bear gets 0.75, because more wipes out single hairs. The skin under the hairs is drawn in their shade: at its own brightness it shines through them, and the coat looks like a smooth haze. `--crop` draws a part of the picture, to compare two settings at many samples in a minute.

- [Extraction plan](docs/extraction-plan.md)
- [Instructions for agents](AGENTS.md)
- [Which factory makes what](../docs/architecture/factories.md)
- How it works today: [producer](../games/arctic-leap/docs/producer.md), [model contract](../games/arctic-leap/docs/factory-contract.md), [stages of the bear](../games/arctic-leap/docs/polar-bear-lifecycle.md), [approved models](../games/arctic-leap/docs/owner-approved-models.md)
