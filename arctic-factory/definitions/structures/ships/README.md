# Ships and boats

The generator [`ship`](../../../producer/af_producer/structures/generators/ship.py) draws a lofted hull from its lines, with decks, houses and gear as components. `definitions generators ship` prints every type. Places are those of a ship's drawing: `x` in metres to starboard, `y` above the host, `z` in metres aft of the bow. A host is `sea`, `deck`, `foredeck`, `sheer` or the top of a house or deck plate by its ID.

`length` and `beam` stretch the ship from its drawn `lines`: hull, houses and places move apart, while doors, windows, rails and gear keep their size. Windows or doors that no longer fit are refused; give that house its own `openings`, as in `trawler-sister-short`. `both: true` draws a second one to port.

## Shapes and colours

| What to change | Where |
| --- | --- |
| Hull | `parameters.form`: `sheer`, `freeboard`, `draught`, `rake`, `bluff`, `flare`, and `stern` (`drawn`, `broad`, `narrow`, `round`, `pointed`). Houses, gear and lettering move along |
| Winter | `parameters.spray`: 0 is a summer without ice, 1 as drawn, up to 2 |
| Paint | The slots `hull`, `trim`, `house`, `gear`, `boottop`, `deck`, one by one or as a scheme from the palettes [`ship-liveries`](../../palettes/ship-liveries.yaml) and [`wooden-boats`](../../palettes/wooden-boats.yaml); `look` shifts them all |
| Livery | Components `stripe` (along the sheer, or slanted slashes with `slant`, `count` and `step`), `emblem` (`disc`, `ring`, `diamond`, `star`, `cross`, `chevron`, `wave`) and `flag` (`pattern`, `colours`, `wind`) |
| Houses | `lean` tips the front aft or forward, `flare` leans the walls out, `bands` paints strips between the openings |
| Funnel | `form`, `taper`, `rake`, `top` and any number of `bands` |

`form` at its defaults changes nothing, so the ships taken over from Python look as before.

| File | Makes |
| --- | --- |
| [fishing-boat](fishing-boat.yaml), [stern-trawler](stern-trawler.yaml), [supply-ship](supply-ship.yaml) | The parts `fishing_boat`, `trawler` and `supply_ship` of AF-SHIP-001, taken over from Python |
| [coast-boats](coast-boats.yaml) | Collection: twelve fishing boats by chance, all from [smack](smack.yaml), and the longliner |
| [skiffs](skiffs.yaml) | Collection: eight open boats with outboard motors, from [settlement-skiff](settlement-skiff.yaml) |
| [work-fleet](work-fleet.yaml) | Collection: four tugs and four trawlers in the liveries of many owners, from [livery-tug](livery-tug.yaml) and [livery-trawler](livery-trawler.yaml) |
| [coastal-longliner](coastal-longliner.yaml) | The fishing boat at 18 m, for lines |
| [trawler-sisters](trawler-sisters.yaml) | The trawler with a black hull, at 32 m, and after a hard winter |
| [research-ship](research-ship.yaml) | The supply ship with laboratories, a hangar and gantries; its variation `patrol` is a patrol ship with slashes |
| [harbour-tug](harbour-tug.yaml), [fjord-boat](fjord-boat.yaml) | Hulls of their own, each with a red variation |
| [ship-finishes](ship-finishes.yaml) | Paints |

New ships go to AF-SHIP-002. The icebreaker and the rescue boat of AF-SHIP-001 stay Python in [`ships.py`](../../../producer/af_producer/structures/ships.py): most of their detail, such as a foam collar, a recovery platform and walls that lean inwards, occurs on no other ship. AF-LANDSCAPE-008 shows the fleet in a harbour.
