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
| `rock-fill` | Level ground of any size with rubble sides, for a whole site | `ground-works` |
| `yard-surface` | Gravel or asphalt under blown snow, with ploughed lanes and snow banks; a fence and cabins as components | `works-yard` |
| `jacket-platform` | Four-legged steel jacket, wells, cellar and main deck; equipment has host `cellar` or `main` | `platform-wellhead`, `platform-satellite` |

Components that any generator may list, in [`components/`](../../../producer/af_producer/structures/components): `process.py` (vessels, pumps, pipe racks, modules, cranes, stairs, ladders, quarters, helideck and more), `plant.py` (silos, chimneys, conveyors, transformers, coolers, gantries, stockpiles, steel platforms, slabs), `enclosures.py` (cabins, fences), `shipping_container.py` and `winter.py` (snow banks, snow sheets, icicles).

- A component's chance follows from its ID, or from `key`. The migrated parts carry keys so that they keep the details they had as Python.
- A design that does not hold together is refused: a door wider than its wall, a stair too steep for its shell, a container with nothing under it, a mast that stands free above its guys.
- The migrated parts stay in AF-PROP-001 and AF-PLATFORM-001; everything new is in AF-INDUSTRY-001.
- `platform_gravity` and `platform_jackup` are still Python, in `platforms.py`, and share its functions with `process.py`.

The `process-pump` component accepts `detailed: true` for longitudinal motor fins, fan grille, bolted feet, guarded coupling and flange details at close and intermediate LODs. The default retains the previous geometry; the estate process plant opts in.

Horizontal `process-vessel` components accept `detailed: true` for layered removable end covers and bolted upper nozzle flanges at LOD0. The default and upright vessels remain unchanged. The process plant opts in for separators and heat exchangers.

The `pipe-rack` and `pipe-run` components accept `detailed: true` for smoother close-view elbows, flange joint seams, selected axial fasteners, and open spoked handwheels with bonnet detail. The estate process rack opts in; the existing default and distant LODs are retained for valid paths.

## On a site

[AF-LANDSCAPE-009](../../../scenes/README.md) shows a selection on one estate. Place `ground_works` at a fixed height, then the yard and every building `beside` it: they stand level, and bedrock that is higher comes through at the edge. Only a part whose name begins with `ground_` carries others. Lanes of `works-yard` are (x, z) from its middle.

## Shapes and colours

Everything here is optional, and can be given by hand or drawn by chance in `variants`. Shared names are in the [specification](../../../docs/structure-definitions.md).

| For | Attribute | Values |
|---|---|---|
| Hall, shape | `roof.form` | `gable`, `mono`, `flat`, `hip`, `gambrel`, `barrel`, `sawtooth` (`teeth`), `monitor` |
| | `roof.ridge`, `pitch`, `overhang`, `parapet` | an uneven gable, slopes and edges |
| | `ribs`, `lay` | `none`, `posts`, `joints`, `frames`; sheet `upright` or `level` |
| | component `annex` | lower wing or, with `inset`, a tower; `form`, `height`, `windows`, `door` |
| | `roller-door.style`, `window-band.rows` | `slats`, `sections`, `boards`; small panes |
| Hall, colour | slots `facade`, `gable`, `accent`, `roof`, `door`, `trim`, `foundation` | any finish |
| | `bands` | coloured strips from `low` to `high` metres; `low: 0` makes a base of brick or concrete |
| | `bays`, `mix` | every so many bays in the accent; a share of the sheets in it by chance |
| Upright tank | `roof.form`, `roof.finish`, `rings` | `cone`, `dome`, `flat`, `floating`; its own colour; stiffeners |
| | `bands`, `wordmark` | strips as a share of the height; letters round the shell with `size`, `at`, `yaw`, `paint` |
| Lying tanks | `ends`; `band` and `ends` of each tank | `dished`, `round`, `flat`; colours |
| `silo` | `cap`, `cover`, `ribs`, `legs`, `foot`, `bands`, `label` | as for tanks |
| `sphere-tank` | `radius`, `legs`, `bands`, `equator`, `stair`, `label` | gas sphere |
| `chimney` | `form`, `flues`, `bands` with `stripes`, `share`, `colours`, `second` | `round` or `square`; one to four flues; painted rings |
| `shipping-container` | `kind`, `doors`, `band`, `cover`, `wordmark`, `lettering` | `dry`, `reefer`, `open-top`, `tank` |
| Mast | `legs`, `face`, `bands`, `colours` | three or four legs; one to five colours in turn |

`park-hall`, `port-tank`, `yard-silo`, `container-load` and `signal-mast` are seeded sets that use them, with the palettes `industrial-schemes`, `tank-colours` and `container-colours`. A `gable` follows its `facade` unless it has a finish of its own. Signs take capitals, digits and spaces.

## Harbour quays

Harbour quays are made by the generator [`quay`](../../../producer/af_producer/structures/generators/quay.py): along Z with the sea end at -Z, the sea at y = 0. `definitions generators quay` lists all settings.

| File | Makes |
| --- | --- |
| `concrete-quay.yaml` | `jetty_concrete` of AF-PROP-001, the same mesh as before it became a definition |
| `fishing-quay.yaml` | A low quay of sheet piles for fishing boats; `days-catch.yaml` is its group of fish tubs |
| `supply-quay.yaml` | 60 m with two cranes, containers and heavy fenders |
| `settlement-quay.yaml`, `settlement-quays.yaml` | A short quay of a settlement, and six drawn by chance |
| `village-wharf.yaml`, `village-wharves.yaml` | Timber wharves with boathouses, two named and eight drawn by chance |
| `old-stone-quay.yaml`, `marina-pier.yaml`, `fuel-quay.yaml`, `timber-port.yaml` | Quays with a T- or L-shaped head, of stone, on open piles, of sheet piles and with a timber front |
| `container-terminal.yaml`, `cargo-quays.yaml` | Gantry cranes, containers and a warehouse, two named and six drawn by chance |
| `harbour-collection.yaml` | All quays and bridges of AF-HARBOUR-001 |

**Shape.** `face` is concrete, sheet-pile, stone, timber or piled (an open deck on piles). `head: {width, length, offset}` adds a piece across the sea end, for a T or an L; its long sides are the hosts `head-port` and `head-starboard`, and what stands on it takes its place from the middle of the quay like everything else. `kerbs: none` leaves the kerbs out.

**Colour.** Slots `walls`, `piles`, `deck`, `cope` and `kerb`, each with any surface: a deck of planks, stone or asphalt. `stripes` has the two colours beside a ladder, `markings: {edge, bays, paint}` the lines on the deck.

**What stands on it**, from [`components/shoreside.py`](../../../producer/af_producer/structures/components/shoreside.py), each with its own colours:

| Component | Shape |
| --- | --- |
| `shed` | width, length, height; `cladding` boards, sheet, brick, stone, plaster or timber; `roof: {form, pitch, cover, paint, overhang}` with form flat, mono, gable, gambrel or barrel; `door: {kind, side, count, width, paint}`; windows, trim, gable_paint, sign |
| `gantry-crane`, `derrick` | span, height, reach, raised boom; lattice or round mast, slew, luff |
| `beacon` | round, square, octagon or lattice, in `bands` of any colours |
| `containers` | rows, tiers, feet, and a list of colours that they take in turn |
| `lamp`, `flag` | six styles of lamp; flags and banners in bands |
| `tank`, `cable-reel`, `lumber` | lying or standing, sawn or logs, wrapped or not |

A new one is a function with `@item` in that file, and nothing else.

What hangs on a wall has a `host` (port, starboard, or sea for the end) and takes only the place along it: z, or x at the sea end. What stands on the deck has no host and takes x and z from the middle; the generator puts it on the deck and clears the snow round it. `goods` puts a Python object of AF-PROP-001 on the quay (crates, boat, drying rack, flagpole); containers, tanks and whatever else is a definition go there as `type: structure`, with y at the height of the deck, and you place them clear of the kerbs yourself. A definition is refused when fittings overlap, block a ladder or stand off the deck, and a drawn variant that does not fit is drawn again.

`key` keeps the grain and wear of a fitting when its `id` changes, and `levels` limits it to some levels of detail; only the migrated quay needs them. To add a fitting, write its drawing in [`components/quayside.py`](../../../producer/af_producer/structures/components/quayside.py), and give it a type in `TYPES` and a line in `STANDING` or `WALL` of the generator.
