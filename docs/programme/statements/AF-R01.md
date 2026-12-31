# AF-R01: Move the 3D Factory out of Arctic Leap

**State.** Steps 0 to 4b merged, the code is in `3d-factory/`. Left: step 7 of the [plan](../../../3d-factory/docs/extraction-plan.md#steps), after AF-R03 and AF-R04.

**Objective.** The code of the 3D Factory lives in `3d-factory/`, no game or other factory depends on its old place, and no asset has changed.

**Why.** The factory makes models for all five games but sits inside one of them. The two depend on each other, and the 2D artwork checks even import one of its files, so a careless move would turn every pull request red.

## Before you start

- REFAC-00 merged. Steps 0 to 3 can start then.
- Step 1 of [CI-01](CI-01.md) before step 4.

Read:

- [Extraction plan](../../../3d-factory/docs/extraction-plan.md): the steps, traps and originals to keep
- [Decision 0004](../../architecture/decisions/0004-frozen-asset-records-stay.md)
- `games/arctic-leap/docs/producer.md`, `structural-ci-routing.md`

## Boundaries

Yours:

- `games/arctic-leap/factory/`, then `3d-factory/`
- `tools/blender_archive.py` and the action that sets up Blender
- Path lines in workflows that name the factory; agree on them with CI-01

Not yours:

- `games/arctic-leap/development/`, `test/`, `production/`, `game/public/models/`: read only, except new files of step 0 below `3d-factory/`
- The code for release authority, beyond moving it
- New models or producer features

## Deliverables

- **Step 0, before 29 January 2027:**
  - Commit a manifest for each saved master, as [decision 0006](../../architecture/decisions/0006-large-files-stay-out-of-git.md) describes, below `3d-factory/development/assets/<id>/<revision>/`. No `.blend` file and no archive goes into Git. The files are in the shared project files under `refac-00/bear-master/`; leave them there, and compare size and SHA-256 when you write the manifest.
  - The approved bear is in `windows-original/` there, revision `9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad`. Open a copy of its master once in Blender 4.5.14. The shipped GLB and the approval register stay as they are. The Linux baseline bear is not the approved bear; keep the two apart.
  - The Frost evidence stays in `refac-00/frost-evidence/` and is not published, by decision of the owner. GitHub workflows cannot read the project files, so retire the FR2 workflows that download a run by number, or give them newly produced inputs.
- **Step 1:** Blender setup to `tools/`.
- **Step 2:** own pinned mesh simplifier.
- **Step 3:** one helper for the repository root. Places found: `produce.py`, `pb11_assemble.py`, `pb11_recover.py`, `runtime_preview.py`, `publish_candidate.py`, `claims.py`, `verify_acceptance.py`, `structural_ci_scope.py`, `optimize_glb.cjs`, `pb11_baseline.cjs`, `polar_bear_stages.cjs`. Search again. List every module that code outside the factory imports.
- **Step 4:** the move, with forwarding files, path filters, clean-checkout checks and sparse checkouts in the same pull request.

## Verification

- Factory tests before and after, listed by file. Before the trial move 38 of 44 test files passed within the limits of that trial
- Stage tests of Arctic Leap, remote adapter tests, `tools/test_runtime_ci_scope.py`, tests in the development lane
- `.levels` files byte for byte the same; hashes of approved models and Frost files unchanged
- One hosted producer run and one Arctic Factory run
- An edit in `3d-factory/` starts the same workflows as an edit at the old place did

## Done when

- The factory imports nothing from a game
- The Arctic Factory gets Blender without Arctic Leap
- Only forwarding files and frozen records name the old path

**Existing work.** Existing PB, FR2 and PERF work goes on in the development lane. Agents there are told before step 4. Release issues [#60](https://github.com/wvsever/IceCrisis/issues/60), [#64](https://github.com/wvsever/IceCrisis/issues/64), [#65](https://github.com/wvsever/IceCrisis/issues/65), [#66](https://github.com/wvsever/IceCrisis/issues/66), [#67](https://github.com/wvsever/IceCrisis/issues/67), [#70](https://github.com/wvsever/IceCrisis/issues/70) stay parked.

**Others wait for this.** AF-R03, AF-R04, AF-R05, GM-01.

## How to work

- Start from the latest `main`. Look at open pull requests and at the [programme](../README.md) for work on the same files. Read the root [AGENTS.md](../../../AGENTS.md) and those of the folders you change.
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers and frozen records stay as they are unless this page says otherwise.
- Nothing waits for an approval ([decision 0007](../../architecture/decisions/0007-nothing-is-approved-yet.md)). Ask the owner only before a public release, a paid service, or destroying what neither Git nor the project files keep.
- No large files, new `.blend` masters or capture sets in Git: they go to the project files, with a [manifest](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- Keep the line "State" at the top of this page true, in the same pull request as the work. Leave the table of the [programme](../README.md) alone. Update a [register](../registers.md) only when a line there became wrong.
