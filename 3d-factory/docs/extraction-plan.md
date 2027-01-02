# Extracting the 3D Factory from Arctic Leap

Plan for [AF-R01](../../docs/programme/statements/AF-R01.md), with the later steps in [AF-R03](../../docs/programme/statements/AF-R03.md) and [AF-R04](../../docs/programme/statements/AF-R04.md). Based on `main` at `72fa4e0f` and on a trial move in a scratch copy. No Blender or hosted run was part of that trial.

## What was there

Before step 4, `games/arctic-leap/factory/` held about 36,000 lines. The producer builds all 19 IDs of the inventory. About 10,000 of the lines, in 39 files, are a release authority that was never switched on: claims, leases, receipts, recovery.

| Coupling to undo | Where |
|---|---|
| The game's build tools import the stage resolver | `game/staged-bear.mjs`, `static-bear.mjs`, `vpt-adult-pair.mjs`, two files in `e2e/` |
| The factory borrows the mesh simplifier from the game's `node_modules` | `factory/derive_lods.cjs` |
| The Arctic Factory downloads Blender through this factory | `blender_archive.py`, named 43 times in workflows |
| The Remote Factory imports the resolver and render code | `remote-factory/adapters/` |
| **The 2D artwork checks import a file from it** | `tools/runtime_ci_scope.py` imports `structural_ci_scope.py` |
| Scripts find the repository by counting parent folders | at least 11 files, listed in the statement |
| Paths in the stage resolver | `polar_bear_stages.cjs` accepts only `games/arctic-leap/` |
| Workflows | 55 name the factory, 33 the development lane |

In the trial, a plain `git mv` made 14 factory test files, the game's stage tests, the remote adapters and the 2D artwork checks fail. Because the artwork checks run on every pull request, **every** pull request in the repository would have turned red.

## Steps

Each step is one pull request that leaves everything working.

| Step | What | Shown by |
|---|---|---|
| 0 | Commit a manifest for each saved master, see [below](#originals-to-keep). The files themselves stay in the project files | Size and SHA-256 of each file agree with its manifest |
| 1 | Move `blender_archive.py` to `tools/`, with one reusable action, [`setup-blender`](../../.github/actions/setup-blender/action.yml). | A producer run and an Arctic Factory run |
| 2 | Give the factory its own mesh simplifier: the exact file of Three.js 0.188.0, in `factory/vendor/`. The npm package `meshoptimizer` 1.1.1 has other bytes, and the digest is part of the records of Frost | The levels of all eight models come out byte for byte the same as before |
| 3 | One helper, `factory_paths.py` and `factory_paths.cjs`, finds the repository root and says where the factory is. No file moves | All factory tests |
| 4 | Move the code to `3d-factory/`. Change every path filter and every clean-checkout check in the same pull request. The dormant release code goes along unchanged | The tests from the trial, one hosted producer run, and proof that an edit in `3d-factory/` starts the same workflows as before |
| 4b | Give the dormant release code its own subfolder, `release/`. Three of its files are still used by live tools: `publish_candidate.py`, `verify_acceptance.py` and the fixtures in `test_integrated_lifecycle.py`. Since removed: those parts are now `candidates.py` and `synthetic_candidates.py`, the rest is in Git history | All factory tests |
| 5 | The resolver also accepts new revisions below `3d-factory/development/assets/<id>/` (AF-R04) | Frost gives the same revision as before |
| 6 | Games find models through the catalogue and no longer by a path into Arctic Leap (AF-R03) | Same hashes in all five builds |
| 7 | Remove the forwarding files. The review scripts in the development lane use the new path, except the eight below | Nothing but frozen records, those eight scripts and texts about history name the old path |

### Forwarding files, not a link

A symbolic link at the old path passed the import tests in the trial. We still do not use one: games are built and played on Windows, where Git usually writes such a link as a text file, and checks for changed files would look at the link and miss the real folder. Small forwarding files stood there until step 7.

### Eight scripts that keep the old path

The records of Frost hold the digest of these scripts, so they stay as they were run. On the current `main` they no longer find the factory when started directly. To repeat such a review, check out the commit that its record names.

`fr2-01-coat-integration-v1/review.py`, `pb-08/groom-review-v1/build_review.py`, `pb-08/guard-relief-v4/build_review.py` and `verify_review.py`, `pb-08/guard-winding-v5/build_winding.py` and `verify_winding.py`, `pb-09/atlas-coverage-v1/build_review.py` and `verify_review.py`.

`pb11_assemble.py` and some other review scripts import one of the first two. They put the new place on the path themselves, so they work on `main`.

### What is used from outside

Found on 31 December 2026 by reading every tracked script and workflow. Workflow files are not in the list, because step 4 changed their paths, except for the bear review workflows.

| Used by | Files of the factory |
|---|---|
| Build tools of Arctic Leap | `polar_bear_stages.cjs` |
| Remote Factory | `polar_bear_stages.cjs`, `validate.cjs`, `optimize_glb.cjs`, `derive_lods.cjs`, `pb11_assemble.py`, `pb11_qualify_assembly.py`, `pb11_compatibility.cjs`, `runtime_preview.py`, `source_verify.py`, `produce.py` |
| 2D artwork checks | `structural_ci_scope.py` |
| Review scripts in the development lane, imported | `deformation_metrics.py`, `pb11_assemble.py`, `pb11_qualify_assembly.py`, `visual_render.py`, and from `producer/`: `bear.py`, `bear_coat.py`, `bear_face.py`, `bear_groom_cards.py`, `bear_motion.py`, `bear_rig.py`, `bear_rig_contract.py`, `blender_io.py`, `core.py`, `rig.py`, `worker.py` |
| The same, started or read as a file | `derive_lods.cjs`, `pb11_compatibility.cjs`, `validate.cjs`, `producer/bear_distal.py` |
| `games/arctic-leap/review/` | `contact_metrics.py`, `visual_qa.py`, `visual_render.py` |
| Bear review workflows | `blender_archive.py`, and `package.json` for `npm install` |

Two things look like paths but had to stay when the code moved: the text `games/arctic-leap/factory/producer` in `produce.py`, which is part of every revision, and all paths in committed records.

Still to do in AF-R04: `source-qualification.py` of the Remote Factory reads the provenance of a bear at its old commit, so it knows only the old paths. It refuses a bear that is assembled after the move until it accepts both.

### What fails without a sound

- Path filters that still name the old folder: the workflows just stop starting.
- `git status -- games/arctic-leap/factory` in build scripts: always clean, whatever changed in `3d-factory/`.
- Sparse checkouts that fetch `game/` and `factory/` only.

## What stays where it is

- `games/arctic-leap/development/`, `test/` and `production/`: masters, revisions, evidence and records ([decision 0004](../../docs/architecture/decisions/0004-frozen-asset-records-stay.md)).
- `games/arctic-leap/game/public/models/`: the approved files.
- Identifiers, schemas, hash rules and rig interface 1.0.0.

## Originals to keep

On 31 December 2026 the archive of [producer run 52551637891](https://github.com/wvsever/IceCrisis/actions/runs/52551637891) was copied to the shared files of the project, and its SHA-256 matches the one GitHub gives. It holds editable masters that are in no Git path. They [stay out of Git](../../docs/architecture/decisions/0006-large-files-stay-out-of-git.md): step 0 commits only their manifests, below `3d-factory/development/assets/<id>/<revision>/`.

| Master | Belongs to | State |
|---|---|---|
| Fish, floe A, floe B, iceberg | The approved models: their GLBs in the archive are byte for byte the registered files. The revisions differ from the registered ones, so these are the best known masters, not proven originals | [Fish](../development/assets/arctic-fish/), [floe A](../development/assets/ice-floe-a/), [floe B](../development/assets/ice-floe-b/), [iceberg](../development/assets/iceberg/) |
| Linux baseline bear, 18 MB, SHA-256 `be749966…` ([recovery page](../../games/arctic-leap/docs/pb11-master-recovery.md)) | A bear of the same source commit as the approved one, with **other bytes**. Never label it as the approved bear | [Manifest](../development/assets/polar-bear-cub/5c66629f306dd3b132c2552da3e45870746c56844cc64b3c75c552daa24c8a29/manifest.json) |
| The owner-approved bear, 18 MB, SHA-256 `a38c54c3…` | Revision `9459e9e3…` of the [approved models](../../games/arctic-leap/docs/owner-approved-models.md), built on Windows. Its record names this master by digest, and its GLB is byte for byte the registered file | Found on the owner's computer on 31 December 2026 and saved. [Manifest](../development/assets/polar-bear-cub/9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad/manifest.json) |
| Floes C, D and E | The approved models | **Not found**, also not in the source, temporary and Blender folders of the owner's computer. Can perhaps be made again from their commit; nobody has tried |

A copy of each of the six masters was opened once in Blender 4.5.14 on 31 December 2026. All images are packed and nothing is linked from outside. The approved bear has 55,434 triangles, 37 joints and 10 clips. Nothing was exported or rendered again.

Frost evidence was copied on the same day: 214 archives that documents, issues or workflows refer to (2.5 GB) and 321 others from the same days (3.3 GB), each checked against the digest that GitHub gives. The originals disappear from GitHub on these dates:

| What | Gone from GitHub |
|---|---|
| 174 captures from play that documents and issues refer to, such as [#668](https://github.com/wvsever/IceCrisis/issues/668) and [#770](https://github.com/wvsever/IceCrisis/issues/770) | 6 and 7 January 2027 |
| 6 archives that FR2 workflows download by run number, and most of the other Frost reviews | 29 and 30 January 2027 |

The README beside the copies lists what was not copied, such as test builds.

The owner decided on 31 December 2026 that it stays in the shared project files and is not published. GitHub workflows and agents outside the project cannot reach it there. Ten FR2 workflows that name a run by number could therefore not work after those dates. AF-R01 removed them in step 0. Their scripts, tests and results stay in the [development lane](../../games/arctic-leap/development/assets/polar-bear-cub/), and the workflow files are in the history of Git:

| Removed workflow | Its scripts |
|---|---|
| `arctic-leap-fr2-03-torso-pose.yml`, `arctic-leap-fr2-03-torso-strain.yml` | `pb-02/torso-v3-pose-v1/`, `pb-02/torso-v3-strain-v1/` |
| `arctic-leap-fr2-04-cheek-throat-review.yml`, `arctic-leap-fr2-04-full-head-review.yml` | `pb-03/cheek-throat-v1/`, `pb-03/full-head-review-v1/` |
| `arctic-leap-fr2-06-attachment-audit.yml`, `arctic-leap-fr2-06-hindpaw-diagnostics.yml` | `pb-05/frost-attachment-v1/`, `pb-05/hindpaw-diagnostics-v1/` |
| `arctic-leap-fr2-08-groom-cause-isolation.yml`, `arctic-leap-fr2-08-whole-card-review.yml`, `arctic-leap-fr2-08-winding-lod-review.yml` | `pb-08/cause-isolation-v1/`, `pb-08/whole-card-lod-v1/`, `pb-08/winding-lod-review-v1/` |
| `arctic-leap-fr2-09-dielectric-source-review.yml` | `pb-09/dielectric-source-v1/` |

To repeat one of these studies, produce its input again from the commit in its README, or run it in a project thread with the saved archive. `arctic-perf02-render-qualification.yml` reads artifact 18250150747 and has the same problem from 29 January 2027; it is no FR2 workflow and was left alone.
