# AE-04A: Water, reflections, foam and spray

**State.** Under way: surface, mirrors, live water, the sea of the games on foot, and the open sea, foam and spray of Ice Race are in the engine. Next is one material for both.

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

## Verification

- The wave function used by the rules and the one drawn give the same height
- Open, use, close: no memory left
- Start each affected game once and look at the result. Time on the card where available

## Done when

- Ice Race and the games on foot draw the same water module with their own settings
- `games/common/view/water.ts` can go

**Existing work.** Continues GPU-04, WG-05, VQ-04 and AR-05. Known faults: [#816](https://github.com/wvsever/IceCrisis/issues/816), [#948](https://github.com/wvsever/IceCrisis/issues/948).

**Others wait for this.** GM-02, GM-04, then GM-01 and GM-03.

## How to work

- Start from the latest `main`. Look at open pull requests and at the [programme](../README.md) for work on the same files. Read the root [AGENTS.md](../../../AGENTS.md) and those of the folders you change.
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers and frozen records stay as they are unless this page says otherwise.
- Nothing waits for an approval ([decision 0007](../../architecture/decisions/0007-nothing-is-approved-yet.md)). Ask the owner only before a public release, a paid service, or destroying what neither Git nor the project files keep.
- No large files, new `.blend` masters or capture sets in Git: they go to the project files, with a [manifest](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- Keep the line "State" at the top of this page true, in the same pull request as the work. Leave the table of the [programme](../README.md) alone. Update a [register](../registers.md) only when a line there became wrong.
