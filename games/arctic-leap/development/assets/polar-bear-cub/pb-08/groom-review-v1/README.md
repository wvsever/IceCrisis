# PB-08 DEV groom review v1

Source-only isolated component review, pinned initial main `9b003b1dfbf42b54717df64a9e4dcfb5b707d40c`. Follows the [DEV/TST/PRD lifecycle](../../../../../docs/polar-bear-lifecycle.md), [grooming contract](../../../../../docs/pb08-regional-groom.md) and [agent instructions](../../../../../AGENTS.md). Includes merged PB-08 #501/#530/#556 and current procedural source, not a new sculpt or an original recovered master. #556 had 13 successful exact-head workflows, including [producer QA](https://github.com/wvsever/IceCrisis/actions/runs/52604732371).

## Scope

Generate an original editable uncompressed master and matching GLB from the current pinned producer and save them outside the repository. Read the actual master UV payload (ExtraA/ExtraB) and count unique source vertices, rejecting missing vertices or conflicting seam values. Report per-region counts, zero-tip counts, guard-tip length quantiles in export metres and mean existing dry clumping; actual card vertices/triangles are inventoried. Fixed export-space bins are coarse diagnostic regions, not anatomically calibrated landmark masks. Zero tips include the deliberately bare features. Underfur density/length, wet clumping and snow retention remain author-side fields, not channels measured in this artifact.

Generate 21 matched 512×512 images: full side, face, ear, shoulder, back, belly, forepaw; each with actual authored silhouette cards enabled, cards disabled, and neutral clay override with cards disabled. The offline source contains no live WebGPU/WebGL shell renderer. Card-off retains baked body material; clay is an anatomical comparison, not a skin shader. Do not describe card-on as the complete runtime fur or infer wet/snow appearance, fur LOD, physical GPU timings, pose stability, or photorealistic acceptance. PB-09 and PB-12 own the corresponding runtime and independent review. This compares presentations of the **same** regenerated source, not earlier/later geometry revisions.

The exact checkout, original registered reference hash (observed, not asserted to be its approved value by this tool), producer and component file hashes, render settings, camera witnesses, source/GLB hashes and evidence bytes are recorded. Review artifacts never become integrated DEV, TST or PRD by CI success. PB-11 #557 owns source recovery; #570 and #576 own body/head review. No edits to their files, stage manifests, source contracts, gameplay, or approved binary. PB-11 must reconcile the torso/head/limb/rig components before integrating groom. No reference photograph is downloaded or embedded. Original procedural contribution follows repository provenance and licensing; no third-party art introduced.

## Run

From this directory, in a clean checkout of the exact full head:

```sh
python -m unittest -v test_groom_statistics
blender -b -t 4 --python-exit-code 1 -P build_review.py -- \
  --expected-head "$(git rev-parse HEAD)" --out /tmp/pb08-dev-review
```

Verify the artifact inventory:

```sh
python review_contract.py --head "$(git rev-parse HEAD)" --root /tmp/pb08-dev-review
```

The Blender command requires the checksum-pinned Blender 4.5.14 distribution and an unused external output directory. The dedicated GitHub workflow is path-scoped to this component and its own workflow file, uses GitHub Free CPU runners, and publishes only a temporary exact-head artifact. It does not rerun unrelated changes or change existing required checks. Artifact verification checks inventory, hashes, PNG/GLB/master headers and statistics; it is not a substitute for Factory canonical validation, fresh-process re-export, actual render inspection or independent review.

## Evidence status

Three local NumPy tests passed: UV seam deduplication and sign decoding, rejection of malformed/missing/conflicting payloads, and complete disjoint regional counts. The tested implementation and test Git blob hashes match the committed files (`d7512fdb35c4ce4ea564baf8f6c5a80e6f6d0763` and `5788f509b2ec254ffcd35bed1d4795f5887a9898`). No actual DEV master, GLB or renders produced in the authoring session (Blender unavailable). This increment provides reproducible source and a scoped workflow; check actual exact-head run and artifact before reporting generated assets. No placeholder binary or invented evidence is committed. Preserve validated output by lossless transfer into a new scoped DEV revision only when actual bytes and provenance are available.
