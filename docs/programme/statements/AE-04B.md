# AE-04B: Ice, snow, land and falling snow

**State.** The shared parts are in the engine and three games draw with them: floes, cracks and hummocks, falling and blowing snow, bursts, powder, paw prints, ski and belt tracks, and the landscape of a development build. Arctic Leap uses the engine's relief prints, which came from it. Its snow surface, snowfall and bursts stay its own for now: no other game uses them, and GM-01 is changing the renderer around them. Open: pictures of a factory as input for a surface, which Last Ice has in `materials.ts` and GM-03 can bring along; and one pass on a real graphics card.

**Objective.** Surfaces and shapes for ice, snow and rock that hold up at two metres and at two kilometres.

**Why.** The ice, rock and mountain files of Ice Race already serve three games. There are three systems for footprints and two for snow on the graphics card.

## Before you start

- [AE-01](AE-01.md).
- [AE-03](AE-03.md) for noise and optics.

Read:

- The moved files `frozen`, `ice`, `ice-shapes`, `rocks`, `mountain`
- `games/common/view/`: `ice-*.ts`, `hummock.ts`, `tracks.ts`, `weather.ts`
- Ice Race `src/view/snow/`
- Arctic Leap `snow-*.ts`, `effects/snowfall*.ts`, `effects/burst-*.ts`
- `arctic-factory/runtime/src/materials.js`, `land.js`, and the PBR sets of the Arctic Factory

## Boundaries

Yours:

- `arctic-engine/ice/`, `arctic-engine/land/`
- Snowfall, blowing snow and powder

Not yours:

- Generating land or bergs as assets: that is the Arctic Factory
- What is ice in the rules. The picture is made from what the server says
- Water ([AE-04A](AE-04A.md))

## Deliverables

1. One surface each for old ice, broken edge, snow and rock, with textures of the Arctic Factory as optional input.
2. Shapes from any convex outline, so that floes that split keep working.
3. One print and track system for paws, skis and sledges, with depth and refilling.
4. One particle system on the graphics card for snowfall, spindrift and powder. Compare Arctic Leap's and Ice Race's.
5. Drawing of an Arctic Factory landscape in a game, now in `games/common/view/`, without naming the factory.

## Done when

- Three games use the modules
- Cracks and edges are readable in a storm

**Existing work.** Continues GPU-05, GPU-07, WG-06, VQ-05, VQ-06, AR-06, AR-10 and packages V3, V6 and V7 of the [photographic plan](../photographic-visuals.md).

**Others wait for this.** GM-02, GM-04, then GM-01 and GM-03.

## How to work

- Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval. If `main` breaks, fix it or revert.
- Small pull requests, started from the latest `main`. A few lines of description are enough.
- No pictures from before, no comparison sets, no reports. Look at the game when you changed what it draws.
- No large files or new `.blend` masters in Git: they go to the [project files](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Keep the line "State" at the top of this page true. Leave the table of the [programme](../README.md) alone.
- Say plainly what does not work. Ask the owner only before a public release, a paid service, or destroying what is kept nowhere else.
