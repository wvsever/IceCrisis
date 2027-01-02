# CI and regression

Only free GitHub runners, no paid service, no extra tools. Work is in [CI-01](../programme/statements/CI-01.md) and [AE-10](../programme/statements/AE-10.md), with execution efficiency tracked in [PERF-06](../programme/reports/PERF-06.md).

## Before the refactoring

71 workflows, of which 34 each serve one experiment on the bear (AF-R01 has since removed ten that needed expiring artifacts). On 31 December 2026 about 1,500 runs finished before 19:00 UTC. Minutes are not the limit, because runners are free for a public repository. **Waiting is**: at most 20 jobs run at once, and at the busiest hour jobs waited up to 85 minutes. From a sample of 250 runs, Arctic Leap's game QA takes about 55% of the time and its graphics suite 18%.

Historical gaps at programme launch (current verification is described below):

- Pull requests are tested on their own head and not together. Only the daily run tests `main` as a whole.
- At launch, no check looked at a picture. Shared capture tooling now rejects flat or invalid pictures; this is not artistic review.
- `main` is not protected. A red check does not stop a merge; it is up to whoever merges.

## Rule

**A component is tested when it changes or when something it uses changes.**

| Component | Uses |
|---|---|
| Engine module | Lower layers of the engine |
| Ice Race, Last Ice, Last Bear Standing, Arctic Rescue | The engine modules they import, the shared models |
| Arctic Leap | The engine modules it imports, the stage resolver, its models |
| Bear Left Rally | Shared simulation, rendering and guarded development-content modules; its [workflow](../../.github/workflows/bear-left-rally.yml) is included in the daily suite |
| 3D Factory, Arctic Factory | The Blender setup |
| Remote Factory | The entrances named by its adapters |
| 2D artwork | Its own folders and manifests only |

A game that imports the engine must have workflow coverage for relevant engine code changes; `engine_imports.py` refuses a workflow that leaves it out.

## Levels

| When | What runs |
|---|---|
| Every pull request | Rules, types, build and boundary checks of what is affected, and one short start of each affected game with WebGPU in software |
| Once a day on `main` | All full browser and render suites, if more than documents changed since the last daily run that passed |
| By hand | Blender renders, bear reviews, large sets of views, the release reports |
| On a real graphics card | Speed and final look. The owner's laptop; never claimed from a runner |

## Checks of the engine

- [`arctic-engine.yml`](../../.github/workflows/arctic-engine.yml) starts for every change in `arctic-engine/`. While the folder holds only documents it checks the boundary and stops. With code it also needs `package.json` and `package-lock.json`, and runs `npm run types` and `npm test` there.
- `tools/ci/engine_imports.py boundary` refuses an import that leaves the engine. Modules may import `three`; `server/` also Node and `ws`; tests and settings any package. Finer rules are tests of the engine itself.
- Every game is tested when engine code changes, not when its documents change. The pull request in which a game first imports the engine adds `- 'arctic-engine/**'` to its workflows; `engine_imports.py consumers` runs with the release guard and names the workflows that lack it.
- Partial checkouts that build Arctic Leap fetch `arctic-engine/` and `3d-factory/` already.

## Which checks a change needs

Each workflow says so itself, in its `paths`. Whoever lets a game use a file outside its folder adds that path to the workflow of the game. `engine_imports.py` checks this for the engine.

`large-files.yml` refuses what [decision 0006](decisions/0006-large-files-stay-out-of-git.md) keeps out of Git. It looks at all commits of a pull request, because a large file that is deleted again stays in Git.

## Bear experiments and the daily run

`bear-review.yml` reviews any experiment: a folder below `games/arctic-leap/development/assets/` with a `review.sh`, which gets the folder for its evidence as its only argument. A pull request that changes such a folder starts it; by hand it takes the folder as input. A new experiment needs no workflow of its own.

Nothing is released, so routine DEV merges follow the root local-check rule. A pull request may break something that only the full suites see; daily CI is intended to detect that, but delayed or unavailable runners mean detection within a day is not guaranteed. `daily.yml` runs those suites on `main` each night, if more than documents changed since the last daily run that passed. GitHub's clock is not reliable, so `daily-start.yml` also starts it after a change on `main` when the last run is more than 26 hours old. A suite that failed, was cancelled or did not run makes the last job fail. Whoever sees that fixes it or reverts the change that caused it. Before a risky change, start the suite of the game by hand on the branch.

## Proving that a move is harmless

| Subject | Proof |
|---|---|
| Rules and physics | The same input gives the same digest over a whole game, before and after |
| Networking | The room and prediction tests of multiplayer games, and one played game in their browser checks |
| Drawing | Types, unit tests, one short start of each affected game, and a look at the result. No pictures from before (owner, 31 December 2026) |
| Assets | SHA-256 of every file in the build |
| Speed | Old and new in turn on the same card, at least twice each. One run proves little: the same build once gave 30 and once 89 long frames |

## Sharing the runners

- A pull request does one thing. Documentation does not travel with code that starts browser suites.
- A newer push cancels the older run of the same pull request.
- Definition repository validation resolves each definition individually, but enumerates the complete part inventory only once per asset within that test. `Library.parts` also reuses its own inventory for duplicate-name detection. Do not cache across revisions, mock libraries or separate test runs. All definition, LOD, provenance and independent build checks remain in place. [Run 53324401337](https://github.com/wvsever/IceCrisis/actions/runs/53324401337) recorded 679 seconds for producer tests after fixture reuse, including 678 seconds for the definition group; compare like-for-like runs before attributing further speedup.
- Arctic Factory producer tests share one module-local fixture landscape baseline across the five terrain/ice test classes, using isolated file and metadata copies. The explicit fresh-build reproducibility and changed-seed tests still run. Numerical library thread pools are capped at one thread per concurrent producer test process, not in the independent workflow build steps. Compare the producer test stage against [run 53311983104](https://github.com/wvsever/IceCrisis/actions/runs/53311983104) (904 seconds, four CPUs); no wall-time saving is claimed until measured.
- For Ice Race, Last Ice, Bear Left Rally, Charge Rage, Last Bear Standing and Arctic Rescue, a pull request runs unit tests, the build and the software WebGPU start in the same runner job per game. The standalone rules/build job runs only in the daily suite; daily browser matrices remain unchanged. Ice Race also runs its Arctic Factory preview tests in the PR job. This avoids six duplicate checkouts, dependency installs and builds on a shared-engine PR without removing tests or backend evidence. Do not split these jobs again merely to increase parallelism while runner slots are saturated.
- A job that only some changes need has a workflow of its own with narrow `paths`, so that other pull requests take no runner for it: [`arctic-factory-producer.yml`](../../.github/workflows/arctic-factory-producer.yml), [`arctic-factory-runtime.yml`](../../.github/workflows/arctic-factory-runtime.yml) and [`arctic-engine-shaders.yml`](../../.github/workflows/arctic-engine-shaders.yml). Looking inside a job whether there is work still waits for a runner. Whoever lets one of them read another file adds it to its `paths`.
- [`run_tests.py`](../../arctic-factory/producer/run_tests.py) finds all producer tests and gives each free CPU the next one. Do not list tests in the workflow: eight modules were forgotten that way.
- Vitest knows no times on a fresh runner and starts the largest file first. Arctic Leap and Bear Left Rally therefore name their longest test files in `vite.config.ts`, so that these start first, and use every CPU. Update that list when another file becomes the longest.
- The browser jobs of a pull request install Chromium without `--with-deps`: GitHub's image has all its libraries, and the option only added fonts for Chinese, Japanese, Thai and Cyrillic.
- `tools/ci/workflows.py` refuses a workflow that GitHub cannot read. GitHub itself says nothing about it in the pull request.
- While several agents work: start full suites by hand only for a reason, and at most two at once.
- Rerun only what failed where safe. Reuse verified pictures, builds and artifacts only when all relevant inputs match (revision, dependencies, configuration, backend and capture controls as applicable). See the [build reuse work](../../remote-factory/docs/perf02-build-preparation.md).
- Pictures that later work depends on are committed or kept in the project files with their hash. Artifacts disappear.
