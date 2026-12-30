# PB-05 paw review v2 — exact-head claw attachment and rest deformation evidence

Pinned baseline: fec43c032cf697c33523e4867e482ac371ae5604. Follows merged #600. Source-only DEV review component; no registered/runtime model or prior immutable revision modified.

Maps each of the 20 generated claws to the combined detail mesh by its material-tagged ordered vertex indices and exact authored positions. Reject mismatches instead of guessing. The review shape keys translate each claw rigidly by its own root displacement, leaving eyes and mouth untouched. This is a review of the existing aggregate rig, not the individual digit rig in PB-06 #602. Do not apply both splay mechanisms in integrated motion without a coordinated contract. PB-06 owns weights and joints; PB-07 owns motion; PB-11 owns assembly.

The CPU Blender builder uses limb-v1 plus paw-load-v1 and reports per-paw affected vertices, offsets and touched-triangle area ratios for skin, fur cards and claws. It saves the editable master at zero load and renders explicit load 0 or 1 using six matched camera angles and two material modes. The separate artifact verifier checks head, load, file hashes, PNG dimensions, counts, new triangle collapses and rigid claw area preservation. These are geometric and evidence checks, not a proof of pad embedding, normal continuity, animated contact or visual quality. Inspect the actual underside and side renders; measure pad/skin seams and peak loaded poses after PB-06/07 integration. No physical load model, GLB morph export, TST or PRD promotion.

Run locally in this directory with NumPy:

    python -m unittest -v test_review_metrics

From a clean checkout with pinned Blender 4.5.14, replace HEAD with exact SHA:

    blender -b -t 2 --python-exit-code 1 -P build_review.py -- --expected-head HEAD --load 0 --out /tmp/pb05-neutral
    blender -b -t 2 --python-exit-code 1 -P build_review.py -- --expected-head HEAD --load 1 --out /tmp/pb05-loaded
    python verify_review.py --head HEAD --load 0 --root /tmp/pb05-neutral
    python verify_review.py --head HEAD --load 1 --root /tmp/pb05-loaded

The dedicated read-only Actions workflow runs prior component tests and both exact-head load variants on CPU, and uploads original review artifacts. No Blender execution or actual artifact is claimed until the workflow completes and its output is inspected. Reference photos remain external only.
