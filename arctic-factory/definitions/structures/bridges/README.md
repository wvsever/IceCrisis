# Bridges

Made by the generator [`girder-bridge`](../../../producer/af_producer/structures/generators/girder_bridge.py), along X with the sea at y = 0. `definitions generators girder-bridge` lists all settings.

| File | Makes |
| --- | --- |
| `sea-bridges.yaml` | `bridge_sea_44` and `bridge_sea_110` of AF-ROAD-001, the same mesh as before they became definitions |
| `arch-bridge.yaml` | A tied arch over a shipping channel, and a white one with concrete parapets |
| `truss-bridge.yaml` | One lane between low trusses, and two lanes under portals |
| `plank-bridge.yaml`, `plank-bridges.yaml` | A plank bridge on steel piles, and four drawn by chance |
| `harbour-bridge.yaml` | A harbour road in a bend, on round piers with heavy heads |

`pier` (columns, blade, hammerhead, piles), `railing` (steel, parapet, timber), `road` (two-lane, one-lane, planks) and `over` (none, tied-arch, truss) combine freely; the crown is the height of an arch or truss above the road. Lamps, channel lights and a service pipe are components. `foot` is where the piers and end walls stop: the sea bridges stop above the sea because a causeway meets them, others go down to the bed.

To add a kind of pier, railing, road or upper structure, write a function in [`components/bridgework.py`](../../../producer/af_producer/structures/components/bridgework.py) and name it in the table there. The surveyed bridges of the Atlantic road stay in Python, because their line comes from the survey.
