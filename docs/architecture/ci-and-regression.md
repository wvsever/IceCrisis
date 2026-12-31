# CI and regression

Only free GitHub runners, no paid service, no extra tools. Work is in [CI-01](../programme/statements/CI-01.md) and [AE-10](../programme/statements/AE-10.md).

## Today

71 workflows, of which 34 each serve one experiment on the bear (AF-R01 has since removed ten that needed expiring artifacts). On 31 December 2026 about 1,500 runs finished before 19:00 UTC. Minutes are not the limit, because runners are free for a public repository. **Waiting is**: at most 20 jobs run at once, and at the busiest hour jobs waited up to 85 minutes. From a sample of 250 runs, Arctic Leap's game QA takes about 55% of the time and its graphics suite 18%.

Gaps that matter for this programme:

- Pull requests are tested on their own head and not together. Nothing tests `main` as a whole.
- No check looks at a picture. A black screen was found by eye.
- `main` is not protected. A red check does not stop a merge; it is up to whoever merges.

## Rule

**A component is tested when it changes or when something it uses changes.** Unknown paths test everything.

| Component | Uses |
|---|---|
| Engine module | Lower layers of the engine |
| Ice Race, Last Ice, Last Bear Standing, Arctic Rescue | The engine modules they import, `games/common/` while it exists, the shared models |
| Arctic Leap | The engine modules it imports, the stage resolver, its models |
| 3D Factory, Arctic Factory | The Blender setup |
| Remote Factory | The entrances named by its adapters |
| 2D artwork | Its own folders and manifests only |

Which engine modules a game uses is read from its imports, not kept by hand.

## Levels

| When | What runs |
|---|---|
| Every pull request | Rules, types, build and boundary checks of what is affected, and one short start of each affected game with WebGPU in software |
| Once a day on `main` | The full browser and render suites of everything that changed since the last daily run that passed |
| By hand | Blender renders, bear reviews, large sets of views, the release reports |
| On a real graphics card | Speed and final look. The owner's laptop; never claimed from a runner |

## Order of the changes

1. **Before any engine code:** the release guard and the path filters know `arctic-engine/` and `3d-factory/`. The guard takes its rules from the base branch, so this has to be merged first. See [below](#checks-of-the-engine).
2. Filters for the two artwork workflows; the release readiness report by hand only; the missing dependencies above.
3. One component map, one entry workflow with a single final result, beside the old workflows until both agree.
4. One action to set up Blender, one review workflow with the experiment as input. Finished experiments keep their folder and evidence.
5. Remove what has been replaced.

## Checks of the engine

- [`arctic-engine.yml`](../../.github/workflows/arctic-engine.yml) starts for every change in `arctic-engine/`. While the folder holds only documents it checks the boundary and stops. With code it also needs `package.json` and `package-lock.json`, and runs `npm run types` and `npm test` there.
- `tools/ci/engine_imports.py boundary` refuses an import that leaves the engine. Modules may import `three`; `server/` also Node and `ws`; tests and settings any package. Finer rules are tests of the engine itself.
- Ice Race and the two games on foot are tested when engine code changes, not when its documents change. **Last Ice and Arctic Leap are not listed yet**, because they do not use the engine and Arctic Leap's suites are the most expensive ones. The pull request in which a game first imports the engine adds `- 'arctic-engine/**'` to its workflows; `engine_imports.py consumers` runs with the release guard and names the workflows that lack it.
- Partial checkouts that build Arctic Leap fetch `arctic-engine/` and `3d-factory/` already.

## Which checks a change needs

[`tools/ci/checks.json`](../../tools/ci/checks.json) maps folders to checks. For the games, `select_checks.py` also follows the relative imports of their code, so an engine module or a file of another game counts for exactly the games that use it. Documents start no browser and no Blender; an unknown path starts everything. Try it on a branch: `python3 tools/ci/select_checks.py select --base origin/main`.

**On trial:** the workflows still start by their own path filters. The workflow `Checks` lists in its summary where the map disagrees with them. Whoever changes a path filter changes the map as well. When both agree, the map takes over and one final result remains.

`large-files.yml` refuses what [decision 0006](decisions/0006-large-files-stay-out-of-git.md) keeps out of Git. It looks at all commits of a pull request, because a large file that is deleted again stays in Git.

## Bear experiments and the daily run

`bear-review.yml` reviews any experiment: a folder below `games/arctic-leap/development/assets/` with a `review.sh`, which gets the folder for its evidence as its only argument. A pull request that changes such a folder starts it; by hand it takes the folder as input. A new experiment needs no workflow of its own.

Nothing is released, so speed comes first: a pull request may break something that only the full suites see, and it stays unnoticed for at most a day. `daily.yml` runs those suites on `main` each night, for everything that changed since the last daily run that passed. A suite that failed, was cancelled or did not run makes the last job fail. Whoever sees that fixes it or reverts the change that caused it. Before a risky change, start the suite of the game by hand on the branch.

In `checks.json`, `"daily": true` marks a suite that never runs on pull requests, and `"both": true` one with a short part for pull requests.

## Proving that a move is harmless

| Subject | Proof |
|---|---|
| Rules and physics | The same input gives the same digest over a whole game, before and after |
| Networking | The room and prediction tests of every game, and one played game in the browser check |
| Drawing | Types, unit tests, one short start of each affected game, and a look at the result. No pictures from before (owner, 31 December 2026) |
| Assets | SHA-256 of every file in the build |
| Speed | Old and new in turn on the same card, at least twice each. One run proves little: the same build once gave 30 and once 89 long frames |

## Sharing the runners

- A pull request does one thing. Documentation does not travel with code that starts browser suites.
- A newer push cancels the older run of the same pull request.
- While several agents work: start full suites by hand only for a reason, and at most two at once.
- Rerun only what failed. Reuse pictures and artifacts of the same commit.
- Pictures that later work depends on are committed or kept in the project files with their hash. Artifacts disappear.
