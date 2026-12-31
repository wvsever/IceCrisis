# AF-R01: Move the 3D Factory out of Arctic Leap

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

- **Step 0, with a date:** commit the saved masters with their record, using the lossless transfer of the root AGENTS.md. The archive and its manifest are in the shared project files under `refac-00/bear-master/`. The approved bear is in `windows-original/` there: commit its `master.blend`, `model.glb` and `candidate.json` unchanged to `3d-factory/development/assets/polar-bear-cub/9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad/`. Check the digests against `candidate.json`, open the master once in Blender 4.5.14, and leave the shipped GLB and the approval register as they are. The Linux baseline bear is not the approved bear; keep the two apart. The Frost evidence that expires is copied to `refac-00/frost-evidence/`; the owner decided that it stays there and is not published. GitHub workflows cannot read the project files, so before 29 January 2027 retire the FR2 workflows that download a run by number, or give them newly produced inputs.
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
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers, approved files and frozen records stay as they are unless this page says otherwise.
- Routine development needs no approval. Ask the owner before a release, a paid service, a changed approved file, or deleting something that Git does not keep.
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- When a pull request is merged, update your row in the [programme](../README.md) and any [register](../registers.md) that changed.
