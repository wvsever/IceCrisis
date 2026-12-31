# AE-04B: Ice, snow, land and falling snow

**State.** In progress: floes, falling snow, bursts, paw prints and breath are in the engine.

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

## Verification

- The browser check that drawn ice equals the ice of the rules still passes
- Number of values passed between shader stages stays under the WebGPU limit ([#949](https://github.com/wvsever/IceCrisis/issues/949) reports a material at that limit)
- A look at two metres and from far, in each light state

## Done when

- Three games use the modules
- Cracks and edges are readable in a storm, looked at in original pictures

**Existing work.** Continues GPU-05, GPU-07, WG-06, VQ-05, VQ-06, AR-06, AR-10 and packages V3, V6 and V7 of the [photographic plan](../../../games/common/docs/photographic-visuals.md).

**Others wait for this.** GM-02, GM-04, then GM-01 and GM-03.

## How to work

- Start from the latest `main`. Look at open pull requests and at the [programme](../README.md) for work on the same files. Read the root [AGENTS.md](../../../AGENTS.md) and those of the folders you change.
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers and frozen records stay as they are unless this page says otherwise.
- Nothing waits for an approval ([decision 0007](../../architecture/decisions/0007-nothing-is-approved-yet.md)). Ask the owner only before a public release, a paid service, or destroying what neither Git nor the project files keep.
- No large files, new `.blend` masters or capture sets in Git: they go to the project files, with a [manifest](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- Keep the line "State" at the top of this page true, in the same pull request as the work. Leave the table of the [programme](../README.md) alone. Update a [register](../registers.md) only when a line there became wrong.
