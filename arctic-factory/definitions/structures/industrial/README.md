# Industrial structures

Harbour quays are made by the generator [`quay`](../../../producer/af_producer/structures/generators/quay.py): along Z with the sea end at -Z, the sea at y = 0. `definitions generators quay` lists all settings. Platforms, power plants and other industrial structures are not definitions yet.

| File | Makes |
| --- | --- |
| `concrete-quay.yaml` | `jetty_concrete` of AF-PROP-001, the same mesh as before it became a definition |
| `fishing-quay.yaml` | A low quay of sheet piles for fishing boats; `days-catch.yaml` is its group of fish tubs |
| `supply-quay.yaml` | 60 m with two cranes, containers and heavy fenders |
| `settlement-quay.yaml`, `settlement-quays.yaml` | A short quay of a settlement, and six drawn by chance |
| `harbour-collection.yaml` | All quays and bridges of AF-HARBOUR-001 |

What hangs on a wall has a `host` (port, starboard, or sea for the end) and takes only the place along it: z, or x at the sea end. What stands on the deck has no host and takes x and z from the middle; the generator puts it on the deck and clears the snow round it. `goods` puts an object of AF-PROP-001 on the quay. A definition is refused when fittings overlap, block a ladder or stand off the deck, and a drawn variant that does not fit is drawn again.

`key` keeps the grain and wear of a fitting when its `id` changes, and `levels` limits it to some levels of detail; only the migrated quay needs them. To add a fitting, write its drawing in [`components/quayside.py`](../../../producer/af_producer/structures/components/quayside.py), and give it a type in `TYPES` and a line in `STANDING` or `WALL` of the generator.
