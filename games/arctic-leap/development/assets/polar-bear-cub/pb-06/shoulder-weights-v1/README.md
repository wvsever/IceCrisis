# PB-06 shoulder weights v1 — isolated DEV contribution

Baseline main: `a51f450eb49e299722b423a5e7c4b10e325ca831`. Owner: PB-06; original procedural source under the repository license. Follows the current development asset lane and PB-06 rig interface 1.0.0. PB-02 #545 is developing a separate torso profile; PB-01 #528 proposes the A1/R coordinate handoff; PB-11 #532 owns integration; #546 proposes stage lifecycle rules. No shared producer or other workstream files changed.

## Problem and proposal

The current global distance weighting and smoothing do not explicitly exclude opposite forelimb or hindquarter influences on the lateral shoulder. A foreign limb influence can pull a scapular surface in an unrelated direction when the bear crouches, launches or climbs. This is a source-level risk, not a confirmed visual defect in the approved GLB.

Derive a compact, mirrored mask from the actual scapula, shoulder and elbow rest landmarks in A1 (shifted author-space before reach). Suppress unrelated limb influences in that envelope and redistribute the removed weight proportionally among existing same-side scapula, upperarm and chest influences, with chest fallback if no receiver has weight. Preserve existing other influences and unchanged rows; apply the existing four-influence reduction only to changed rows. No new bones, scale, IK, animation, mesh geometry, collision or runtime changes. Mask parameters are provisional artistic controls, not measured adult polar bear anatomy. This is not a corrective morph or proof of volume preservation.

## Reproduce

From this directory with NumPy:

    python -m unittest test_shoulder_weights

From a clean checkout using Blender 4.5.14, replace HEAD with the exact full commit:

    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --variant baseline --out /tmp/pb06-baseline
    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --variant pb06 --out /tmp/pb06-shoulder

The explicit DEV builder regenerates the source master and runtime GLB using the existing producer and records file hashes, variant and actual body skin statistics. It does not publish binaries. The existing producer's fur cards inherit the corrected surface weights. The exact owner-approved GLB is not regenerated or replaced by this change.

## Review and integration gate

Review fur-off and fur-on matched poses of both generated variants: neutral, walk, run, crouch, launch, catch, landing, swim and climb. Inspect scapula translation under load, chest-to-arm transition, axillary pinching, surface area/volume loss, clipping and contact. Record exact master/GLB hashes, frame, camera, applied reach transform and evaluated deformation metrics; do not infer these from the weight summary. Coordinate any changed shoulder geometry or rig endpoints with PB-02, PB-07 and PB-11, re-run the mask on the integrated mesh and compare against its own baseline. No Blender execution, actual renders, evaluated deformation acceptance or runtime qualification supplied in this source-only PR. The tests are analytical fixtures and do not establish aesthetic improvement. No canonical asset, TST snapshot or PRD promotion.
