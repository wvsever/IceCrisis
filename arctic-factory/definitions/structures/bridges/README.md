# Bridges

Made by the generator [`girder-bridge`](../../../producer/af_producer/structures/generators/girder_bridge.py), along X with the sea at y = 0. `definitions generators girder-bridge` lists all settings with their limits.

| File | Makes |
| --- | --- |
| `sea-bridges.yaml` | `bridge_sea_44` and `bridge_sea_110` of AF-ROAD-001, the same mesh as before they became definitions |
| `great-bridge.yaml` | The abstract base of the larger ones below |
| `cable-bridge.yaml`, `suspension-bridge.yaml` | Bridges on cables, with an A-shaped, H-shaped, needle, portal or twin pylon |
| `arch-bridge.yaml`, `basket-arch-bridge.yaml`, `deck-arch-bridge.yaml`, `truss-bridge.yaml` | Arches over or under the road, and trusses |
| `stone-viaduct.yaml`, `trestle-bridge.yaml`, `plank-bridge.yaml` | Masonry, brick and timber |
| `town-bridge.yaml`, `harbour-bridge.yaml`, `snake-bridge.yaml` | Paths, lanterns, flags, a lookout, bends |
| `road-bridges.yaml`, `cable-bridges.yaml`, `plank-bridges.yaml` | Ten, five and four drawn by chance |

## Shape

| Parameter | Choices |
| --- | --- |
| `pier` | columns, blade, hammerhead, piles, vee, stone, trestle |
| `beams` | twin, box, slab, plate (steel girders), viaduct (round arches of masonry down to the sea bed, which replace piers and beams) |
| `over` | none, tied-arch, truss, cable-stayed, suspension, deck-arch (under the road). On the middle span, or on all with `every_span: true` |
| `crown` | Metres from the road to the top of what is over it, or down to the springing of a deck-arch |
| `hangers`, `lean` | upright, crossed, fan, none; degrees by which tied arches lean together |
| `lattice` | warren, pratt, crossed, k |
| `pylon` | portal, h-frame, a-frame, twin, needle |
| `railing`, `railing_height` | steel, parapet, timber, pickets, wires, panels, barrier, stone; times the usual height |
| `road`, `lines` | two-lane, one-lane, planks, cobbles, gravel, grating; usual, both, edges, none |
| `path` | `{side: none, port, starboard or both, width}`: a raised path beside the road |
| `line`, `bend`, `rise` | arc or s-bend, how far to the side and how high |

Components: `lamps` (six styles), `banners` (flags or banners in bands of your colours), `lookout`, `service-pipe`, `channel-light`.

## Colour

Slots of `materials`: `steel` (arches, trusses, edges of cable bridges), `girders`, `railing`, `timber`, `piers`, `ends`, `kerbs`, `parapet`, `pylon`, `piles`, `cables`, `path`. A concrete slot that is left out takes the parameter `concrete`. Each takes another surface too: masonry piers, a pylon of painted steel. `road_paint` and `middle_line` colour the road. The palettes [`bridge-schemes`](../../palettes/bridge-schemes.yaml) and [`bridge-steel`](../../palettes/bridge-steel.yaml) have colours that go together.

`foot` is where the end walls stop: the sea bridges stop above the sea because a causeway meets them, others go down to the bed.

To add a kind of pier, railing, road or upper structure, write a function in [`components/bridgework.py`](../../../producer/af_producer/structures/components/bridgework.py) and name it in the table there. The surveyed bridges of the Atlantic road stay in Python, because their line comes from the survey.
