# Buildings

Houses, offices, research stations and other buildings. An exact reconstruction (`exact: true`) and a base to vary are separate definitions. IDs are stable; see [the contract](../../../docs/structure-definitions.md).

## Houses

`houses/` holds wooden houses of Greenland and Norway for the generator `house`. Its module, `producer/af_producer/structures/generators/house.py`, explains sides, places and what is derived; `python -m af_producer.structures.definitions generators house` prints every setting.

| Files | What they are |
|---|---|
| `greenland-small-*`, `greenland-large`, `norway-farmhouse`, `norway-rorbu` | The houses of `AF-HOUSE-001`, exact. Scenes use them by part name. |
| `greenland-house`, `norwegian-house`, `norwegian-rorbu` | Bases with places relative to the walls, and their named `variations`. |
| `greenland-settlement-houses`, `norwegian-village-houses`, `norwegian-rorbuer` | Seeded variants of those bases. |
| `greenland-settlement`, `norwegian-village` | Collections of all of these for a site in a scene. |

For a new house extend a base: change `parameters` and `materials`, and use `changes` for porches, dormers, sheds and verandas. Say `at`, or `door` with `offset`, where a thing should move along with the size, and `x` only where a place is measured. Leave out snow, drifts, paths and icicles unless they were observed: they follow from wind, roof and stairs. Paints, roofs and foundations are named in `../../finishes/house-paints.yaml`.
