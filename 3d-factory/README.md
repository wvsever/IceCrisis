# 3D Factory

Makes characters, animals and carried objects for all games: meshes, rigs, clips, fur and their materials, with Blender and without outside images or models.

The code came from `games/arctic-leap/factory/` with [AF-R01](../docs/programme/statements/AF-R01.md). Only [forwarding files](../games/arctic-leap/factory/README.md) are left there. Models, revisions and evidence of Arctic Leap stay in its folder.

```sh
npm --prefix 3d-factory install --ignore-scripts --no-audit --no-fund --package-lock=false
npm --prefix 3d-factory test
python3 3d-factory/produce.py --blender /verified/blender --out /output/produced --jobs 3
```

- [Extraction plan](docs/extraction-plan.md)
- [Instructions for agents](AGENTS.md)
- [Which factory makes what](../docs/architecture/factories.md)
- How it works today: [producer](../games/arctic-leap/docs/producer.md), [model contract](../games/arctic-leap/docs/factory-contract.md), [stages of the bear](../games/arctic-leap/docs/polar-bear-lifecycle.md), [approved models](../games/arctic-leap/docs/owner-approved-models.md)
