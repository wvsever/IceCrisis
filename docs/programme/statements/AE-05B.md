# AE-05B: Sky, weather, sun, shadows and lamps

**State.** In progress: [#996](https://github.com/wvsever/IceCrisis/pull/996).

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

## Verification

- Pictures of every state and halfway between two states
- Shadows do not crawl when the camera turns: a short row of pictures
- Hazards stay readable in storm and night

## Done when

- The games on foot blend states during a match with the module
- Ice Race's courses look the same as before

**Existing work.** Continues WG-04, VQ-07, AR-07, AR-08, PB-10 and package V2 of the photographic plan. Known fault: [#815](https://github.com/wvsever/IceCrisis/issues/815).

**Others wait for this.** GM-02, GM-04, then GM-01 and GM-03.

## How to work

- Start from the latest `main`. Look at open pull requests and at the [programme](../README.md) for work on the same files. Read the root [AGENTS.md](../../../AGENTS.md) and those of the folders you change.
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers and frozen records stay as they are unless this page says otherwise.
- Nothing waits for an approval ([decision 0007](../../architecture/decisions/0007-nothing-is-approved-yet.md)). Ask the owner only before a public release, a paid service, or destroying what neither Git nor the project files keep.
- No large files, new `.blend` masters or capture sets in Git: they go to the project files, with a [manifest](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- Keep the line "State" at the top of this page true, in the same pull request as the work. Leave the table of the [programme](../README.md) alone. Update a [register](../registers.md) only when a line there became wrong.
