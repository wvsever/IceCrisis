# AE-05A: One last pass

**State.** In progress: a last pass for each renderer merged in [#982](https://github.com/wvsever/IceCrisis/pull/982); [trial with Last Ice](../../../arctic-engine/picture/README.md#trial-with-last-ice) done. Open: timing on a real graphics card, then the speed ideas of #941.

**Objective.** Contact shadow, glare, fog, exposure and film in one pass that games configure, and that costs less than today.

**Why.** Ice Race's last pass is used by three games and costs 3 to 4 milliseconds on the measured laptop. Last Ice and Arctic Leap each have their own. The three games cannot forget it without a black screen.

## Before you start

- [AE-01](AE-01.md): `picture/` and the light contract.
- Use the timers of [AE-10](AE-10.md) when they exist; do not wait for them.

Read:

- Issue [#941](https://github.com/wvsever/IceCrisis/issues/941): measurements and suspicions
- `picture.ts` and `film.ts` after the move
- `games/last-ice/src/view/light-pipeline.ts`, `light-screen.ts`
- Arctic Leap `node-presentation.ts`, `glare.ts`, and its unused ambient occlusion

## Boundaries

Yours:

- `arctic-engine/picture/`

Not yours:

- Sky and shadows ([AE-05B](AE-05B.md))
- Temporal anti-aliasing. No game has it; it is a separate experiment for later
- The look of a game. Its settings belong to the game

## Deliverables

1. Parts that can be switched on their own, each with a name in the timer.
2. Settings come in as values. No globals; opening the renderer does not turn it on.
3. Sun, cloud and fog come from the game. Today the light rays in both games on foot follow the sun of Ice Race.
4. The bright, jagged edges in Arctic Leap (#948) and the fixed 28% of sky light in contact shadows are candidates for improvement, after the move.
5. The speed ideas of #941 come only after the measurement for that game, as the owner decided.

## Done when

- The done list of [#941](https://github.com/wvsever/IceCrisis/issues/941) except its speed item
- A trial with Last Ice shows whether it can adopt the pass and what it would lose

**Existing work.** Takes over [#941](https://github.com/wvsever/IceCrisis/issues/941). Continues GPU-06, VQ-03 and AR-08.

**Others wait for this.** GM-02, GM-04, GM-03, GM-01.

## How to work

- Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval. If `main` breaks, fix it or revert.
- Small pull requests, started from the latest `main`. A few lines of description are enough.
- No pictures from before, no comparison sets, no reports. Look at the game when you changed what it draws.
- No large files or new `.blend` masters in Git: they go to the [project files](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Keep the line "State" at the top of this page true. Leave the table of the [programme](../README.md) alone.
- Say plainly what does not work. Ask the owner only before a public release, a paid service, or destroying what is kept nowhere else.
