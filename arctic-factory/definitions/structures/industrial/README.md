# Industrial structures

Halls, storage, plants, masts and small platforms. The folder a file is in means nothing to the tools. How definitions work is in the [specification](../../../docs/structure-definitions.md); `python -m af_producer.structures.definitions generators NAME` lists what each generator takes.

| Generator | Draws | Examples |
|---|---|---|
| `industrial-hall` | Clad steel hall with a gable, single-pitch or flat roof. Doors, windows, docks, vents and flues are components with a wall or the `roof` as host | `workshop-hall`, `warehouse`, `fish-factory`, `power-station-hall`, `estate-shed` (seeded) |
| `industrial-plant` | Anything from the component lists below, on one or more slabs; halls and tanks go in as `type: structure` | `power-station`, `process-plant`, `aggregate-plant`, `substation`, `cement-silos` |
| `storage-tank` | Upright tank: cone or dome, stair or ladder, with or without a bund | `fuel-tank-large`, `depot-tank`, `farm-tank` (seeded) |
| `lying-tanks` | One to six tanks on saddles | `fuel-tanks-small`, `power-station-tanks` |
| `shipping-containers` | 10, 20 and 40 ft containers, stacked, with lashings and snow | `container-red`, `container-stack`, `container-row` |
| `guyed-mast` | Lattice mast with antennas | `radio-mast`, `relay-mast`, `relay-mast-broadcast` |
| `jacket-platform` | Four-legged steel jacket, wells, cellar and main deck; equipment has host `cellar` or `main` | `platform-wellhead`, `platform-satellite` |

Components that any generator may list, in [`components/`](../../../producer/af_producer/structures/components): `process.py` (vessels, pumps, pipe racks, modules, cranes, stairs, ladders, quarters, helideck and more), `plant.py` (silos, chimneys, conveyors, transformers, coolers, gantries, stockpiles, steel platforms, slabs), `enclosures.py` (cabins, fences), `shipping_container.py` and `winter.py` (snow banks, snow sheets, icicles).

- A component's chance follows from its ID, or from `key`. The migrated parts carry keys so that they keep the details they had as Python.
- A design that does not hold together is refused: a door wider than its wall, a stair too steep for its shell, a container with nothing under it, a mast that stands free above its guys.
- The migrated parts stay in AF-PROP-001 and AF-PLATFORM-001; everything new is in AF-INDUSTRY-001.
- `platform_gravity` and `platform_jackup` are still Python, in `platforms.py`, and share its functions with `process.py`. Quays and bridges are not here.
