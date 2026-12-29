# PB-05 limb v1 — isolated adult female limb sculpt

Pinned main: 7fe12d35f6e6c14a8bef11d289749c089ac2aef3. Merged #494/#523/#548 already provide paw definition, flatter cushions, curved claws and local pad material in the procedural producer. The currently registered runtime bear is not equivalent to that regenerated producer baseline. This source-only DEV component follows the [stage lifecycle](../../../../../docs/polar-bear-lifecycle.md); PB-11 alone integrates it into a shared DEV model.

## Geometry

Add elbow and proximal forearm definition, restrained carpal taper, forward stifle and posterior calf volume, and a distinct hock transition. Preserve current paw envelope below Y=.105 m, all pad/claw and rig anchors, collision, and torso above Y=.33 m. The two leg fields are separated longitudinally. The symmetric local delta is bounded; meshing/decimation can nevertheless change global vertex correspondence. No claim that these authored values establish adult-scale proportions or authentic loaded anatomy.

The proposal is complementary to PB-02 torso-v1 (zero at and below Y=.33 m), PB-06 shoulder weights and PB-07 motion. Confirm final seams and pose behaviour with those owners. PB-08 must inspect coat lay after regeneration. No shared producer or registered runtime files changed. Species reference and age target follow adult-polar-bear.md; no external photographs stored or copied.

## Reproduction

From this directory with NumPy:

    python -m unittest -v test_limb_profile.py

In a clean checkout with pinned Blender 4.5.14, run matched variants separately, substituting the actual checkout SHA:

    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --variant baseline --out /tmp/pb05-limb-baseline
    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --variant pb05 --out /tmp/pb05-limb-candidate

The builder is adapted from PB-02's isolated review builder, with six matched rest views (side, forelimbs, hindlimbs, front, rear, sole) in clay and coat modes. It builds original editable and runtime drafts outside the repository and records source head, variant and output hashes. These are instructions for obtaining real review evidence, not evidence that renders already exist. Inspect against matched baseline for joint readability, mass, pad visibility and absence of seam defects. The original source recovery, actual Blender runs, posed crouch/landing/swim evaluation, deformation metrics, export validation and independent visual assessment remain outstanding. Preserve actual outputs only by verified lossless transfer into a separate scoped DEV revision. No TST nomination, PRD replacement or owner approval.

Contributor: PB-05; original procedural code under repository license.
