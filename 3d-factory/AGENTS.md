# 3D Factory agent instructions

Read the root [AGENTS.md](../AGENTS.md), [which factory makes what](../docs/architecture/factories.md) and the [extraction plan](docs/extraction-plan.md).

The code is here; `producer/` makes the models. Work on revisions of a model in the [development asset lane of Arctic Leap](../games/arctic-leap/AGENTS.md#development-asset-lane-owner-directed), under its rules.

Rules:

- **Any model may be improved and replaced.** Nothing is approved ([decision 0007](../docs/architecture/decisions/0007-nothing-is-approved-yet.md)). A new version is a new revision; the old one stays. When a game gets it, update its hashes in the register in the same pull request and look at it in the game.
- **Records are frozen.** Never edit a committed `stage.json`, `assembly.json`, `registration-inputs.json`, `qualification.json` or evidence file, not even a path in it. Its revision is a hash of its content.
- **Masters stay out of Git.** New `.blend` files, archives and capture sets go to the shared project files, with a manifest in the revision folder ([decision 0006](../docs/architecture/decisions/0006-large-files-stay-out-of-git.md)). Committed ones stay.
- **Identifiers stay.** `polar-bear-cub` is the ID of the adult bear. The PB and FR2 names stay too.
- The factory imports nothing from a game. It delivers data: an editable master, a GLB, levels of detail, a record with hashes, source and licence.
- Characters, animals, rigs, clips, fur, skin, eyes, carried objects and vehicles that somebody drives belong here. `producer/vehicle.py` and `producer/rally_car.py` need only Python and NumPy. Land, ice, shore, buildings, ships and surfaces belong to the [Arctic Factory](../arctic-factory/README.md).
- New characters go through DEV freely, without a record. For something that is to be reviewed, write a [descriptor](../arctic-factory/contracts/README.md#models-and-engine-modules) in `development/assets/<id>/<revision>/`. TST and PRD follow the [lifecycle](../docs/architecture/lifecycle.md).
- There is no release code. The unused code for claims, leases, receipts and publication was removed; what production uses of it is in `candidates.py` and `synthetic_candidates.py`.
- Use the pinned Blender version. Keep original renders in full size, and say what was measured, what was looked at and what was not.
