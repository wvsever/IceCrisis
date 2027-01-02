# Ships and boats

The generator [`ship`](../../../producer/af_producer/structures/generators/ship.py) draws a lofted hull from its lines, with decks, houses and gear as components. `definitions generators ship` prints every type. Places are those of a ship's drawing: `x` in metres to starboard, `y` above the host, `z` in metres aft of the bow. A host is `sea`, `deck`, `foredeck`, `sheer` or the top of a house or deck plate by its ID.

`length` and `beam` stretch the ship from its drawn `lines`: hull, houses and places move apart, while doors, windows, rails and gear keep their size. Windows or doors that no longer fit are refused; give that house its own `openings`, as in `trawler-sister-short`. `both: true` draws a second one to port.

| File | Makes |
| --- | --- |
| [fishing-boat](fishing-boat.yaml), [stern-trawler](stern-trawler.yaml), [supply-ship](supply-ship.yaml) | The parts `fishing_boat`, `trawler` and `supply_ship` of AF-SHIP-001, taken over from Python |
| [coast-boats](coast-boats.yaml) | Collection: eight seeded fishing boats and the longliner |
| [coastal-longliner](coastal-longliner.yaml) | The fishing boat at 18 m, for lines |
| [trawler-sisters](trawler-sisters.yaml) | The trawler with a black hull, at 32 m, and after a hard winter |
| [research-ship](research-ship.yaml) | The supply ship with laboratories, a hangar and gantries |
| [harbour-tug](harbour-tug.yaml), [fjord-boat](fjord-boat.yaml) | Hulls of their own, each with a red variation |
| [ship-finishes](ship-finishes.yaml) | Paints |

New ships go to AF-SHIP-002. The icebreaker and the rescue boat of AF-SHIP-001 are still Python in [`ships.py`](../../../producer/af_producer/structures/ships.py).
