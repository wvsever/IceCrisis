# sources

Provenance receipts, rights reviews and the small scans and measurements that the producer reads: no bulk DEMs, credentials or copied reference photography.

| File | Status |
| --- | --- |
| [receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json](receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json) | Original procedural terrain. Approved for isolated DEV/TST work by the workstream, not by the owner. Makes no geographic claim. |
| [receipts/SRC-AF-SYNTHETIC-GLACIER-001.json](receipts/SRC-AF-SYNTHETIC-GLACIER-001.json) | Original procedural glacier. Same approval. |
| [receipts/SRC-AF-SYNTHETIC-SEAICE-001.json](receipts/SRC-AF-SYNTHETIC-SEAICE-001.json) | Original procedural sea ice. Same approval. |
| [receipts/SRC-AF-PROCEDURAL-MATERIALS-001.json](receipts/SRC-AF-PROCEDURAL-MATERIALS-001.json) | Original procedural materials up to 31 December 2026; superseded by 002. Same approval. |
| [receipts/SRC-AF-PROCEDURAL-MATERIALS-002.json](receipts/SRC-AF-PROCEDURAL-MATERIALS-002.json) | Materials computed by the producer, the rock from the scan below. Same approval. |
| [receipts/SRC-AF-POLYHAVEN-MARBLE-CLIFF-05.json](receipts/SRC-AF-POLYHAVEN-MARBLE-CLIFF-05.json) | CC0 scan of a cliff, in `scans/marble-cliff-05/` (3.7 MB). Same approval. |
| [receipts/SRC-AF-ORIGINAL-LIGHTING-001.json](receipts/SRC-AF-ORIGINAL-LIGHTING-001.json) | Original lighting recipes. Same approval. |
| [receipts/SRC-AF-KARTVERKET-STORSEISUNDET-001.json](receipts/SRC-AF-KARTVERKET-STORSEISUNDET-001.json) | Line of one bridge deck, 14 stations in `measured/`, from height data of Kartverket, CC BY 4.0. Same approval. Name Kartverket wherever the bridge is used. |
| [receipts/SRC-AF-KARTVERKET-ATLANTIC-ROAD-001.json](receipts/SRC-AF-KARTVERKET-ATLANTIC-ROAD-001.json) | Ground, road and bridges of 3.2 km of the Atlantic road, in `measured/`, from the height models of Kartverket, CC BY 4.0. `survey_atlantic_road.py` makes it again. Name Kartverket wherever it is used |
| [receipts/SRC-AF-KARTVERKET-ATLANTIC-SURROUNDINGS-001.json](receipts/SRC-AF-KARTVERKET-ATLANTIC-SURROUNDINGS-001.json) | The islands, mountains, houses and trees around that road, in `measured/`, from the height models and the register of buildings of Kartverket, CC BY 4.0. `survey_atlantic_surroundings.py` makes it again. Name Kartverket wherever it is used |
| [receipts/SRC-AF-KARTVERKET-TROLLSTIGEN-001.json](receipts/SRC-AF-KARTVERKET-TROLLSTIGEN-001.json) | Road, ground, bridge and river of Trollstigen and the mountains around it, in `measured/`, from the height models of Kartverket, CC BY 4.0. `survey_trollstigen.py` makes it again. Name Kartverket wherever it is used |
| [receipts/SRC-AF-KARTVERKET-HAMNOY-001.json](receipts/SRC-AF-KARTVERKET-HAMNOY-001.json) | E10 from Hamnøy to Reine with ground, shores, bridges, houses, fish racks, trees and the peaks around, in `measured/`, from the height models of Kartverket, CC BY 4.0. `survey_hamnoy.py` makes it again. Name Kartverket wherever it is used |
| [receipts/SRC-AF-KARTVERKET-ORNEVEGEN-001.json](receipts/SRC-AF-KARTVERKET-ORNEVEGEN-001.json) | Road, ground and shore of Ørnevegen, the mountains around the Geirangerfjord, its waterfalls and the houses of Geiranger, in `measured/`, from the height models of Kartverket, CC BY 4.0. `survey_ornevegen.py` makes it again. Name Kartverket wherever it is used |
| [receipts/SRC-AF-KARTVERKET-BERGSBOTN-001.json](receipts/SRC-AF-KARTVERKET-BERGSBOTN-001.json) | Fv862 at Bergsbotn on Senja with ground, shore, houses, woods, the deck of the viewpoint and the mountains around, in `measured/`, from the height models of Kartverket, CC BY 4.0. `survey_bergsbotn.py` makes it again. Name Kartverket wherever it is used |
| [receipts/SRC-AF-KARTVERKET-GEIRANGERFJORD-001.json](receipts/SRC-AF-KARTVERKET-GEIRANGERFJORD-001.json) | What one sees from Ørnevegen besides: the mountains to 13 km, the cliff of the Seven Sisters and the houses at Grande, in `measured/`, from the same models, CC BY 4.0. `survey_geirangerfjord.py` makes it again. Name Kartverket wherever it is used |
| [receipts/SRC-AF-KARTVERKET-SOGNEFJELLET-001.json](receipts/SRC-AF-KARTVERKET-SOGNEFJELLET-001.json) | Road and ground of Sognefjellsvegen, the lodge Sognefjellshytta, and the mountains around, in `measured/`, from the height models of Kartverket, CC BY 4.0. `survey_sognefjellet.py` makes it again. Name Kartverket wherever it is used |
| [receipts/SRC-AF-KARTVERKET-STRYNEFJELLSVEGEN-001.json](receipts/SRC-AF-KARTVERKET-STRYNEFJELLSVEGEN-001.json) | Road, ground, lakes and boulders of Gamle Strynefjellsvegen and the mountains around, in `measured/`, from the height models of Kartverket, CC BY 4.0, and its rows of guard stones from the road register of Statens vegvesen, NLOD 2.0. `survey_strynefjellsvegen.py` makes it again. Name both wherever it is used |
| [receipts/SRC-AF-KARTVERKET-VALLAVIK-001.json](receipts/SRC-AF-KARTVERKET-VALLAVIK-001.json) | Roads, tunnels, kerbs and walls of the roundabout inside the mountain at Vallavik and the Hardanger Bridge, in `measured/`, from the road register of Statens vegvesen, NLOD 2.0, and the land, the fjord and the mountains around, from the height models of Kartverket, CC BY 4.0. `survey_vallavik.py` makes it again. Name both wherever it is used |
| [arcticdem-rights-review.md](arcticdem-rights-review.md) | ArcticDEM: not acquired, needs owner approval. |

The scan and the line of the bridge are the only external sources. An asset whose source has no approved receipt cannot be resolved.

A receipt is named `<receiptId>.json` and follows [source-receipt.schema.json](../contracts/schemas/source-receipt.schema.json). Descriptors record its SHA-256, so editing a receipt invalidates every descriptor that cites it: add a new receipt instead. Check one from `contracts/`:

```
python -m af_contracts validate ../sources/receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json
```

Follow [Factory instructions](../AGENTS.md) and [roadmap](../docs/roadmap.md).
