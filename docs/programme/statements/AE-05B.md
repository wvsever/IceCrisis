# AE-05B: Sky, weather, sun, shadows and lamps

**State.** Merged: one sky and light states that blend, in Ice Race and the games on foot ([#996](https://github.com/wvsever/IceCrisis/pull/996)), and the shadow methods ([#1038](https://github.com/wvsever/IceCrisis/pull/1038), [which one when](../../../arctic-engine/light/README.md)). The games on foot have steady shadows ([#1042](https://github.com/wvsever/IceCrisis/pull/1042)), and recipes of the Arctic Factory can be read into a state. The storm of a match already comes over any state; no rules change the time of day yet. Left: a look at speed and edges on a real graphics card, and at WebGL 2. Lamps stay in Ice Race, as no second game uses them. [#815](https://github.com/wvsever/IceCrisis/issues/815) is open.

**Objective.** Shared light for clear, golden, overcast, storm and night that games can blend during play.

**Why.** There are five skies, two auroras and several ways to keep shadows stable or cheap. Ice Race's sky serves three games but is tied to its course.

## Before you start

- [AE-01](AE-01.md).
- [AE-03](AE-03.md) for scattering.

Read:

- Ice Race `sky`, `light`, `aurora`, `dusk.ts`, `still.ts`, `kept.ts`, `lamps.ts`
- Arctic Leap `atmospheric-scattering.ts`, `stable-sun-shadow.ts`, `sun-shadow-filter.ts`, `aurora-node.ts`, `shaders/cloud-slab.ts`
- Last Ice `light-shade.ts`, `light-cull.ts`, `nature-sky.ts`
- `arctic-factory/runtime/src/lighting.js` and the light recipes

## Boundaries

Yours:

- `arctic-engine/sky/`, `arctic-engine/light/`

Not yours:

- The last pass ([AE-05A](AE-05A.md))
- Snow in the air ([AE-04B](AE-04B.md))
- When the weather changes in a match. The rules say so

## Deliverables

1. A light state as data: sun, sky, haze, cloud, exposure. States blend. Recipes of the Arctic Factory can be read into it.
2. One sky with clouds and one aurora, chosen by looking at them in the games.
3. Few shadow methods, chosen by kind of scene: an open landscape, a small arena, an indoor level with lamps. Do not force one on all.
4. Lamps in large numbers from Ice Race, if a second game uses them.
5. All use of Three.js internals goes through `gpu/three-internals.ts`.

## Done when

- The games on foot blend states during a match with the module
- Ice Race's courses look the same as before

**Existing work.** Continues WG-04, VQ-07, AR-07, AR-08, PB-10 and package V2 of the photographic plan. Known fault: [#815](https://github.com/wvsever/IceCrisis/issues/815).

**Others wait for this.** GM-02, GM-04, then GM-01 and GM-03.

## How to work

- Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval. If `main` breaks, fix it or revert.
- Small pull requests, started from the latest `main`. A few lines of description are enough.
- No pictures from before, no comparison sets, no reports. Look at the game when you changed what it draws.
- No large files or new `.blend` masters in Git: they go to the [project files](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Keep the line "State" at the top of this page true. Leave the table of the [programme](../README.md) alone.
- Say plainly what does not work. Ask the owner only before a public release, a paid service, or destroying what is kept nowhere else.
