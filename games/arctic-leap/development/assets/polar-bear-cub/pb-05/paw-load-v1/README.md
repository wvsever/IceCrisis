# PB-05 paw-load v1 — isolated DEV deformation experiment

Pinned main: 52642b856946cbd739c9ae6f8a4876e97c34f164; follows merged #575. Original repository-licensed source, not a released asset or measured biomechanics. Uses the merged limb-v1 field as the review baseline. The existing producer still uses provisional author-space dimensions.

The continuous rest-space map introduces four independent normalized load controls, lateral toe splay stronger than palm expansion, and restrained vertical cushion compression about the fixed sole floor. Fore/hind response differs. The field fades out before the midline, upper limb and remote anatomy; it is topology preserving and does not change rig weights or joint locations. The numeric controls are art parameters, not contact forces. A separate rigid-root translation helper is provided for future known per-claw groups. The combined facial/claw mesh is intentionally unchanged in the review builder because per-claw attachment groups are not yet available; this is a known visual limitation. No new animation channels, gameplay contact changes, or runtime morph export.

PB-06 #577 owns distal weights, PB-07 owns motion and load envelopes, PB-08 owns grooming, PB-11 owns assembly and PB-12 owns independent TST review. The load map is evaluated before skinning. Fur card vertices receive the same continuous map in the experiment; final groom-root consistency and normal handling require review. Existing pad attachment, claw rigidity and foot placement under animated load must be tested on exact integrated geometry before adoption. Do not infer anatomical acceptance from a rest-pose screenshot.

## Reproduce

From this directory with NumPy:

    python -m unittest -v test_paw_load

From a clean checkout with Blender 4.5.14:

    blender -b --python-exit-code 1 --python build_paw_review.py -- --expected-head HEAD --load 0 --out /tmp/pb05-paw-neutral
    blender -b --python-exit-code 1 --python build_paw_review.py -- --expected-head HEAD --load 1 --out /tmp/pb05-paw-loaded

Replace HEAD with the actual checkout SHA. The builder is designed to generate an editable review master with four shape keys per skin/coat mesh, output hashes, per-paw displacement statistics and twelve matched original rest views per explicit load (0, .5 or 1). The saved master defaults to zero load; inspect it with individual keys at 0, .5 and 1 and compare matched unloaded and loaded renders. No binary, test execution, actual Blender output, animation/deformation witness or exact-head visual evidence is supplied with this source-only revision. Validate pad seams and triangle strain, digit intersections, claw attachment, sole contact, normals and fur roots in neutral/crouch/launch/landing/swim poses before PB-11 integration. The rig, runtime GLB, TST and PRD remain unchanged.
