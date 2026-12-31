# preview/ice-race: a playable, local-only build of Ice Race with Factory objects

Review-only DEV lane: nothing here writes to `games/`, and no build may be written inside the repository. A preview is not a release: Factory content may only reach players after the owner has approved it, see [lifecycle](../../docs/lifecycle.md).

The landscapes in `parts.js` stand there with houses, platforms, ships, jetties and small scenery from AF-HOUSE-001, AF-PLATFORM-001, AF-PROP-001 and AF-SHIP-001. The course, the quays, the water, the snow and the rules are those of the game. The build also offers the courses that are on trial (`TRIALS` in `src/sim/courses.ts`), which players do not see.

```sh
cd arctic-factory/producer                                                  # with Blender's Python
python -m af_producer.structures --out OBJECTS --asset AF-HOUSE-001 --asset AF-PROP-001 --asset AF-SHIP-001 --asset AF-PLATFORM-001
python -m af_producer.structures.textures --out SURFACES
(cd ../../games/ice-race && npm ci)
node ../preview/ice-race/preview.mjs --objects OBJECTS --surfaces SURFACES --out BUILD --serve
```

- `preview.mjs` checks the hashes of the objects and surfaces, builds the unchanged game with its own Vite configuration, and puts `objects.js` in the place of the `...-objects.ts` that each landscape imports. The build fails when the game stops importing one of those modules. `--serve` also runs the races, on this computer only.
- `parts.js` lists the landscapes, and says which part stands for each thing in their plans. `LEFT_OUT` names the pipes of platforms that would hang in the course.
- Each object is drawn at the simplest level of detail that is nowhere more than a pixel off. Objects out of sight are not drawn.
- The build is about 170 MB, because it holds all parts at all levels and uncompressed surfaces. That is for a local test only.
