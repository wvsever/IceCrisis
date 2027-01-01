# Factories: who makes what, and how it reaches a game

Two factories make content. A third part, the Remote Execution Factory, makes nothing: it [runs work](remote-execution.md).

## Ownership

| Kind | Maker | Remarks |
|---|---|---|
| Characters and animals: mesh, rig, clips, fur, skin, eyes | 3D Factory | Also the bear cub that Arctic Rescue needs |
| Carried or worn objects, fish, HUD pictures, sound sets of the inventory | 3D Factory | Sound stays here until AE-09 needs something else |
| Vehicles that somebody drives | 3D Factory | The pickup of Charge Rage. The car of Bear Left Rally is made in its own code |
| Land, mountains, glaciers, shore, caves | Arctic Factory | |
| Floes, bergs, brash, ridges | Arctic Factory for everything new | Existing floes and iceberg keep their historical 3D Factory IDs and recorded revisions; development replacements follow decision 0007. `producer/ice.py` remains historical. The files that games load now come from [`game_ice.py`](../../arctic-factory/producer/af_producer/game_ice.py), which uses the GLB export of the 3D Factory |
| Buildings, ships, platforms, harbour, car parks and other fixed structures | Arctic Factory | |
| Surfaces of the environment: snow, ice, rock, wood, steel | Arctic Factory | |
| Light recipes, scenes, distant pictures | Arctic Factory | |
| Shader code, water that moves, weather, particles | Arctic Engine | A factory may deliver numbers and textures for it |
| Objects that one game makes in its own code | That game | They move to a factory when a second game wants them |
| CC0 photographs and props of Last Ice | Last Ice, listed in its [credits](../../games/last-ice/public/CREDITS.md) | The catalogue lists them, so that others can find them |
| Ice Crisis 2D artwork | Its own pipeline | Not part of either factory |

Both producers have their own noise, PNG and mesh code. That stays so. Merging it would change output bytes and hashes and nobody would see a difference.

## From a factory to a game

1. A producer writes files to a folder outside the repository.
2. A **descriptor** names the ID, revision, files with SHA-256, source, licence, tools and dependencies.
3. The [catalogue](../../tools/assets/README.md) knows where each revision is. The original five games use the catalogue for registered model revisions, as recorded by AF-R03 and GM-01. Bear Left Rally currently generates its car and roadside objects in code and uses Arctic Factory `AF-LANDSCAPE-002` via the guarded development-content route.
4. A game's **build** asks for an ID at an exact revision, checks the hashes and copies the files. A wrong hash stops the build.
5. In the browser the shared engine loader reads the files where adopted; Arctic Leap retains its own loader. Loaders know data formats, not factory code.

What each side can rely on:

| Subject | Contract today | Direction |
|---|---|---|
| Descriptor and hash | Two formats: the candidate and stage records of the 3D Factory, and [`af_contracts`](../../arctic-factory/contracts/README.md) | New kinds use the form of `af_contracts`. Old records keep theirs and are read through an adapter. No fourth format |
| Levels of detail | `.levels` index lists beside a GLB; separate `-lod0` to `-lod2` files | Both stay. The catalogue says which one a file uses |
| Rig | [Interface 1.0.0](../../games/arctic-leap/docs/pb-06-rig-interface.md): 37 joints, 10 clips | A change needs AE-06 and the 3D Factory together |
| Axes | Metres, Y up; landscapes face −Z, characters +Z | Stays |
| Development content in a game | Marked builds in `dist-development/` ([rules](../../arctic-factory/docs/lifecycle.md#use-in-development-builds-of-the-games)) | Stays. The route covers both factories once the catalogue does |

## What a factory may not do

- Import from a game or from the engine. The one exception today is the [Ice Race preview](../../arctic-factory/preview/ice-race/), a local tool that builds that game with factory objects. It is a consumer that happens to live in the factory; GM-02 keeps it working, and it is not a pattern to copy.
- Decide collisions, courses or rules. It may deliver outlines and anchors that a game chooses to use.
- Publish or promote. No production authority is active.

`arctic-factory/runtime/` contains both things: `loader.js`, `content.js`, `canonical.js` and `land.js` are part of the data contract and stay. Its renderer, sky, water and shadows are the factory's viewer. They stay as a viewer; what games need from them goes to the engine once, and the viewer may then use the engine's version.
