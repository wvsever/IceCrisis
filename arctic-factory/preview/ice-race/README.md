# preview/ice-race: a playable, local-only build of Ice Race with Factory objects

Review-only DEV lane: nothing here writes to `games/`, and no build may be written inside the repository. A preview is not a release: Factory content may only reach players after the owner has approved it, see [lifecycle](../../docs/lifecycle.md).

The harbour of Ice Race stands there with houses, ships, jetties and small scenery from AF-HOUSE-001, AF-PROP-001 and AF-SHIP-001. The course, the quays, the water, the snow and the rules are those of the game.

```sh
cd arctic-factory/producer                                                  # with Blender's Python
python -m af_producer.structures --out OBJECTS --asset AF-HOUSE-001 --asset AF-PROP-001 --asset AF-SHIP-001
python -m af_producer.structures.textures --out SURFACES
(cd ../../games/ice-race && npm ci)
node ../preview/ice-race/preview.mjs --objects OBJECTS --surfaces SURFACES --out BUILD --serve
```

- `preview.mjs` checks the hashes of the objects and surfaces, builds the unchanged game with its own Vite configuration, and puts `objects.js` in the place of `harbour-objects.ts`. The build fails when the game stops importing that module. `--serve` also runs the races, on this computer only.
- `parts.js` says which part stands for each thing in the plan of the harbour.
- Each object is drawn at the simplest level of detail that is nowhere more than a pixel off. Objects out of sight are not drawn.
- The build is about 76 MB, because it holds all parts at all levels and uncompressed surfaces. That is for a local test only.
