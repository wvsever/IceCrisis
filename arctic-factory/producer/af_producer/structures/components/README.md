# Reusable structure components

Parts of buildings that draw with the [Kit](../kit.py) in the frame of their host: u to the right, y up, +z outwards. They take dimensions and a `Finish` (surface, tint, wear) as arguments and know no particular building; the caller reads those from a [definition](../../../../definitions/README.md).

| Module | Draws |
| --- | --- |
| `openings.py` | aluminium window, window band with upright blinds, round window, sectional door, roller shutter |
| `facades.py` | clad wall, brick wall over a plastered foot with clinging snow, panel joints, staggered joints of a gable |
| `roofs.py` | solar roof with snow at its edges, fascia and verge, downpipe |
| `access.py` | steel stairs, swept paving, sunken drive with canopy |
| `walls.py` | walls in storeys with glazing, rows of windows, doors, glazed entrances, accents, fins, colour bands, mosaics, balconies, bays, sunshades, louvres, shutters and portholes, on six claddings; works out the openings once and keeps them clear of whatever stands against the wall |
| `rooftop.py` | flat roof with parapet, roofs in six other forms, smooth or seamed, with wind-blown snow; chimneys, skylights, flagpoles, ventilation units, stacks, masts, domes, a lookout, solar racks |
| `fittings.py` | cooker, work table and fish crates of a terrace |
| `process.py` | vessels, pumps, cabinets, modules, cranes, pipe racks and runs, cable trays, stairs, ladders, lattice towers, quarters, helideck, antennas: the equipment of `platforms.py` for definitions |
| `plant.py` | silos, chimneys, conveyors, dry coolers, transformers, switch gantries, stockpiles, steel platforms, slabs |
| `piping.py` | valve, flange |
| `enclosures.py` | equipment cabin, mesh fence |
| `shipping_container.py` | 10, 20 and 40 ft container |
| `winter.py` | snow bank, snow sheet, row of icicles |
| `ship_gear.py` | deck gear of ships: winches, cranes, gantries, masts, funnels, boats, containers, frozen spray |
| `fishing_gear.py` | gear of small fishing boats: derrick, line hauler, tubs, buoys, fenders along the side |

Every component has all three levels of detail. Put a new one here when a second structure needs it or when a definition has to choose it; do not copy a Kit primitive.

Plain functions are called by a generator; one that several generators offer to definitions is registered with `@component` of [`design.py`](../design.py). Build on Kit, and do not repeat what it has. See the [specification](../../../../docs/structure-definitions.md#components).
