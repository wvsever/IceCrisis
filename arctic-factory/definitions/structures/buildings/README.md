# Buildings

Houses, offices, research stations and other buildings. Keep an exact reconstruction (`exact: true`) apart from the bases that others extend, and say in `provenance` what it rests on.

- [aguilonius-headquarters.yaml](aguilonius-headquarters.yaml): the head office of Charge Rage, part `office` of AF-LANDMARK-001, drawn by the generator `terrace-office`. The [photographic review](../../../docs/aguilonius-photo-review.md#migration-to-a-definition) says which value holds which correction.

## Houses

`houses/` holds wooden houses of Greenland and Norway for the generator `house`. Its module, `producer/af_producer/structures/generators/house.py`, explains sides, places and what is derived; `python -m af_producer.structures.definitions generators house` prints every setting.

| Files | What they are |
|---|---|
| `greenland-small-*`, `greenland-large`, `norway-farmhouse`, `norway-rorbu` | The houses of `AF-HOUSE-001`, exact. Scenes use them by part name. |
| `greenland-house`, `norwegian-house`, `norwegian-rorbu` | Bases with places relative to the walls, and their named `variations`. |
| `greenland-settlement-houses`, `norwegian-village-houses`, `norwegian-rorbuer` | Seeded variants of those bases. |
| `greenland-settlement`, `norwegian-village` | Collections of all of these for a site in a scene. |

For a new house extend a base: change `parameters` and `materials`, and use `changes` for porches, dormers, sheds and verandas. Say `at`, or `door` with `offset`, where a thing should move along with the size, and `x` only where a place is measured. Leave out snow, drifts, paths and icicles unless they were observed: they follow from wind, roof and stairs. Paints, roofs and foundations are named in `../../finishes/house-paints.yaml`.
