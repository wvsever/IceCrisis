# Norwegian roads

`AF-ROAD-001` holds what makes the roads in the [references for the Norwegian Grand Stage](../../games/bear-left-rally/docs/norwegian-grand-stage-references.md) of Bear Left Rally recognisable. DEV only. `AF-LANDSCAPE-007` puts the second sector together on its real ground, and the stage Atlantic Road of the game is driven on the same numbers.

| Sector | Made for it | Was there already |
| --- | --- | --- |
| 01 Lofoten | | `norway_rorbu`, `drying_rack`, `boathouse`, `jetty_timber` |
| 02 Atlantic road | `AF-TERRAIN-003`, `bridge_atlantic_*`, `bridge_storseisundet`, `bridge_sea_*`, `causeway_*` | |
| 03 Senja | `guardrail_*` | |
| 04 Trollstigen | `bridge_stone_arch`, `parapet_*` | |
| 05 Gamle Strynefjellsvegen | `marker_stones_*`, `marker_stones_bank_*` | `boulder_*`, `scree` |
| 06 Sognefjellet | `snow_cut_*` | |
| 07 Geiranger | `guardrail_*`, `parapet_*` | `norway_farmhouse`, `church` |

Missing: real terrain and road lines as assets for the other six sectors, waterfalls, mountain vegetation in summer, tunnels, the Storvalen bridge and the viewpoints.

## The Atlantic road

[`atlantic-road.json`](../sources/measured/atlantic-road.json) has the ground, the middle of the road and the bridges of 3.2 km near Storseisundet, from Kartverket's height models. Everything else is made from it:

- **`AF-TERRAIN-003`:** the skerries on a grid of 2 m, with the bed of the road. The houses and car parks of the real place are not there.
- **`bridge_atlantic_*`:** the four bridges on their own lines: two probably over Hulvågen, Storseisundet, and a short one in the east. They fit this ground only; `survey.place` says where each stands.
- **`road_atlantic_*`:** the asphalt between the bridges, in 19 lengths that meet without gaps. It goes on over the bridges, and no snow lies on any of it (owner, 1 January 2027).
- **`bank_atlantic_*`:** broken stone on the twelve stretches where the height data shows a bank. Every level has the same stones; far away one stands for several.
- **`AF-LANDSCAPE-007`:** all of it together, with thirteen cameras. Four houses of the collection `norwegian-village` and three fishing cabins of `norwegian-rorbuer` stand on the island before the eastern Hulvågen bridge. They are invented: nothing stands there in the real place. A site needs about 16 m to the next one and ground that the rock fill under it (`ground_house`) can reach on all sides; the build refuses it otherwise. `python scenes/build_landscape.py --scene AF-LANDSCAPE-007 --out DIR` makes it, without the fjord, in about a minute the first time.

The game has a copy of the file, and a test compares the two. A new survey therefore needs a new copy.

## Placing the parts

- **Direction:** every part runs along X. The road lies towards -Z of a barrier or a cutting, and towards +Z of marker stones.
- **High bridge:** sea level is Y = 0, and the two ends of the deck are at (-129.1, 20.7, 0) and (129.1, 20.7, 0). The road arrives at about 9.5 degrees to X, from the +Z side, and falls by about 8.6%. `causeway_high` continues it: turn it by 350.5 degrees at the -X end and by 189.5 degrees at the +X end, with its middle 21 m beyond the end of the deck along the road.
- **Road surface:** the three kinds of bridge carry their own asphalt. Everywhere else the road belongs to the game, and a causeway has a bare top to lay it on.
- **Stone arch:** Y = 0 is the ground at its feet, and the road is 9 m above it.
- **Cuttings:** both ends of a `snow_cut` have the full height, so pieces can stand end to end.
- **Collision** belongs to the game. `roads.measured()` gives the line of the high bridge.

## What is measured and what is not

<<<<<<< HEAD
- **Measured:** the line and the height of the Storseisundet deck, from [Kartverket's 1 m surface model](../sources/receipts/SRC-AF-KARTVERKET-STORSEISUNDET-001.json); ground, road and bridges of the Atlantic road, from [both models](../sources/receipts/SRC-AF-KARTVERKET-ATLANTIC-ROAD-001.json); road, land, river and mountains of Trollstigen, from [both models](../sources/receipts/SRC-AF-KARTVERKET-TROLLSTIGEN-001.json), road, land, shore and mountains of Ørnevegen with the houses of Geiranger, from [both models](../sources/receipts/SRC-AF-KARTVERKET-ORNEVEGEN-001.json), and road, land and peaks of E10 from Hamnøy to Reine with its houses, quays, footbridges, fish racks and trees, from [both models](../sources/receipts/SRC-AF-KARTVERKET-HAMNOY-001.json); road, land, lakes, boulders and mountains of Gamle Strynefjellsvegen with its rows of guard stones, from [both models and the road register](../sources/receipts/SRC-AF-KARTVERKET-STRYNEFJELLSVEGEN-001.json); and road, land and mountains of Sognefjellet with the lodge, from [the same models](../sources/receipts/SRC-AF-KARTVERKET-SOGNEFJELLET-001.json); for now these are read by the game alone: no asset of the factory uses them.
=======
- **Measured:** the line and the height of the Storseisundet deck, from [Kartverket's 1 m surface model](../sources/receipts/SRC-AF-KARTVERKET-STORSEISUNDET-001.json); ground, road and bridges of the Atlantic road, from [both models](../sources/receipts/SRC-AF-KARTVERKET-ATLANTIC-ROAD-001.json); road, land, river and mountains of Trollstigen with its guard stones, concrete walls and railings, from [both models and the road register](../sources/receipts/SRC-AF-KARTVERKET-TROLLSTIGEN-001.json), road, land, shore and mountains of Ørnevegen with the houses of Geiranger, from [both models](../sources/receipts/SRC-AF-KARTVERKET-ORNEVEGEN-001.json), and road, land and peaks of E10 from Hamnøy to Reine with its houses, fish racks and trees, from [both models](../sources/receipts/SRC-AF-KARTVERKET-HAMNOY-001.json); road, land, lakes, boulders and mountains of Gamle Strynefjellsvegen with its rows of guard stones, from [both models and the road register](../sources/receipts/SRC-AF-KARTVERKET-STRYNEFJELLSVEGEN-001.json); and road, land and mountains of Sognefjellet with the lodge, from [the same models](../sources/receipts/SRC-AF-KARTVERKET-SOGNEFJELLET-001.json); for now these are read by the game alone: no asset of the factory uses them.
>>>>>>> d1a983d0f1eafe8fb86a06d7c7229fb6077f478f
- **Invented:** on that ground all relief finer than 4 m, the snow, and everything under water.
- **Published figures:** its length of 260 m and its main span of 130 m.
- **Estimated from photographs:** everything else, including the span and height of the stone arch.
- **Photographs looked at:** pictures on the pages of the Norwegian Scenic Routes for sectors 01, 02, 04, 05 and 06. Of the twenty Wikimedia pictures (P01 to P20) none could be downloaded on 1 January 2027, because the site limited requests, so none has been compared. No photograph is in the repository.
