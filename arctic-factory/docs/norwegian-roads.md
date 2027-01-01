# Norwegian roads

`AF-ROAD-001` holds what makes the roads in the [references for the Norwegian Grand Stage](../../games/bear-left-rally/docs/norwegian-grand-stage-references.md) of Bear Left Rally recognisable. DEV only; no landscape and no game uses it yet.

| Sector | Made for it | Was there already |
| --- | --- | --- |
| 01 Lofoten | | `norway_rorbu`, `drying_rack`, `boathouse`, `jetty_timber` |
| 02 Atlantic road | `bridge_storseisundet`, `bridge_sea_*`, `causeway_*` | |
| 03 Senja | `guardrail_*` | |
| 04 Trollstigen | `bridge_stone_arch`, `parapet_*` | |
| 05 Gamle Strynefjellsvegen | `marker_stones_*`, `marker_stones_bank_*` | `boulder_*`, `scree` |
| 06 Sognefjellet | `snow_cut_*` | |
| 07 Geiranger | `guardrail_*`, `parapet_*` | `norway_farmhouse`, `church` |

Missing: real terrain and road lines, waterfalls, mountain vegetation in summer, tunnels, the Storvalen bridge and the viewpoints.

## Placing the parts

- **Direction:** every part runs along X. The road lies towards -Z of a barrier or a cutting, and towards +Z of marker stones.
- **High bridge:** sea level is Y = 0, and the two ends of the deck are at (-129.1, 20.7, 0) and (129.1, 20.7, 0). The road arrives at about 9.5 degrees to X, from the +Z side, and falls by about 8.6%. `causeway_high` continues it: turn it by 350.5 degrees at the -X end and by 189.5 degrees at the +X end, with its middle 21 m beyond the end of the deck along the road.
- **Road surface:** the three kinds of bridge carry their own asphalt. Everywhere else the road belongs to the game, and a causeway has a bare top to lay it on.
- **Stone arch:** Y = 0 is the ground at its feet, and the road is 9 m above it.
- **Cuttings:** both ends of a `snow_cut` have the full height, so pieces can stand end to end.
- **Collision** belongs to the game. `roads.measured()` gives the line of the high bridge.

## What is measured and what is not

- **Measured:** the line and the height of the Storseisundet deck, from [Kartverket's 1 m surface model](../sources/receipts/SRC-AF-KARTVERKET-STORSEISUNDET-001.json).
- **Published figures:** its length of 260 m and its main span of 130 m.
- **Estimated from photographs:** everything else, including the span and height of the stone arch.
- **Photographs looked at:** pictures on the pages of the Norwegian Scenic Routes for sectors 01, 02, 04, 05 and 06. Of the twenty Wikimedia pictures (P01 to P20) none could be downloaded on 1 January 2027, because the site limited requests, so none has been compared. No photograph is in the repository.
