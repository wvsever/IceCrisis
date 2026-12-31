# AE-04A: Water, reflections, foam and spray

**State.** Merged: every deliverable is in the engine, and Ice Race and the games on foot draw their water with it ([how and why](../../../arctic-engine/water/README.md)). Left: a comparison with the surfaces of Arctic Leap and Last Ice, a look on a real graphics card and on WebGL 2, and spray behind a racing boat. The surface of Arctic Leap follows in GM-01, that of Last Ice in GM-03.

**Objective.** Water that several games share, from calm fjord to storm, with waves that agree with the rules.

**Why.** The games have two water simulations on the graphics card, five ways to reflect, and four sea surfaces. The wave tile of Ice Race already serves three games.

## Before you start

- [AE-01](AE-01.md).
- [AE-03](AE-03.md) for optics; start on the wave tile and mirror without it.

Read:

- Ice Race `water.ts`, `water-waves.ts`, `live.ts`, `mirror.ts`, `foam-field.ts`, `spray-gpu.ts`
- `games/common/view/`: `water.ts`, `reflection.ts`, `swell.ts`, `drops.ts`
- Arctic Leap `ocean-*.ts`, `water-compute.ts`
- Last Ice `nature-waves.ts`, `nature-mirror.ts`

## Boundaries

Yours:

- `arctic-engine/water/`
- Spray and foam particles

Not yours:

- Ice, snow and falling snow ([AE-04B](AE-04B.md))
- Waves that carry boats or floes in the rules. The picture follows them
- The FFT ocean of Arctic Leap, unless a game takes it into use

## Deliverables

1. Look at the surfaces side by side: near the bear, from a boat, low sun, storm. Choose one base and say why.
2. One wave tile with place, wind and size as input.
3. One interactive simulation for wakes and splashes, after a comparison of Ice Race's and Arctic Leap's.
4. One interface for reflections with the few methods that are really needed: a flat mirror, and a cheap one for far water.
5. Foam and spray from events that the game sends.

## Done when

- Ice Race and the games on foot draw the same water module with their own settings
- `games/common/view/water.ts` can go

**Existing work.** Continues GPU-04, WG-05, VQ-04 and AR-05. Known faults: [#816](https://github.com/wvsever/IceCrisis/issues/816), [#948](https://github.com/wvsever/IceCrisis/issues/948).

**Others wait for this.** GM-02, GM-04, then GM-01 and GM-03.

## How to work

- Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval. If `main` breaks, fix it or revert.
- Small pull requests, started from the latest `main`. A few lines of description are enough.
- No pictures from before, no comparison sets, no reports. Look at the game when you changed what it draws.
- No large files or new `.blend` masters in Git: they go to the [project files](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Keep the line "State" at the top of this page true. Leave the table of the [programme](../README.md) alone.
- Say plainly what does not work. Ask the owner only before a public release, a paid service, or destroying what is kept nowhere else.
