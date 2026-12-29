# PB-06 — adult bear rig interface, increment 1

Baseline: `0921502765c35076bc4a98b46bc9ed50f2953340`. This is a compatibility-first engineering increment,
not a new adult bear asset. See [adult art direction](adult-polar-bear.md)
and [VP-02A rig integrity](vp-02a-rig-integrity.md).

## Version 1.0.0

The existing author-space skeleton is the source of truth for rest landmarks.
It has an origin root, body/pelvis/chest, two articulated neck joints,
head/jaw/tongue, bilateral lids/ears/scapulae, four four-segment limb chains
and belly/ham/tail secondary motion. Author-space metres, +X left, +Y up,
+Z forward; Blender conversion and quaternion export remain as implemented
in `factory/producer/blender_io.py`. Joint names, parent relationships,
evaluation ordering and clip names are stable. No rest coordinates are
changed by this increment. Existing paw and toes are aggregate joints,
not five individually articulated digits; PB-05 and PB-07 must agree
any future extension before it is exported. Do not equate aggregate toe
controls with individual anatomical toes.

- PB-02/03/05: use `bear_rig_contract.landmarks(skeleton())` to obtain
  actual named head/tail attachments rather than duplicate constants.
  New adult landmarks must be coordinated with skin weighting and motion.
- PB-07/VP-02: preserve the existing four paw parameter tuples (forward,
  lift, heel roll, outward, extra toe turn) and clip names. Paw-ball and
  tip positions are available in diagnostics; these are skeletal points,
  not measured skin-to-ground contacts. Do not reinterpret them as
  collision dimensions. Retargeting must revalidate limb reach and contact.
- PB-11/grooming: attach via named bones and existing weights; secondary
  motion anchors are reported explicitly. No runtime morph targets or
  corrective shapes introduced here.

Additive metadata may be a minor version; removal, renaming or reparenting
requires a new major interface and coordinated runtime/animation review.
A change to rest landmarks must be recorded and checked against the exact
editable master, weights and all ten clips even with stable joint names.

## Diagnostics

From the repository root, with NumPy installed:

```sh
python games/arctic-leap/factory/producer/bear_rig_review.py --out /tmp/pb06
```

This produces a side/front SVG skeleton contact sheet and a JSON report
for every authored clip frame, with proper rotation error, connected-chain
gap and paw ball/tip positions. It is an original procedural pose
visualization, not mesh deformation, photo reference, Blender rendering or
runtime evidence. The rest validation is invoked in the existing producer
skeleton function. The skin diagnostic validates a supplied exported weight
matrix, with no change to weighting; it is not yet a GLB extractor.

## Outstanding qualification

Anatomical adult rest positions, deformation topology, individual toe
controls, corrective deformation, real skin/pad/claw intersections and
retargeting need the coordinated adult mesh and agreed landmarks. Use
existing exact-head producer Blender/GLB review, surface strain and contact
diagnostics, fur-disabled and fur-enabled matched poses, including crouch,
launch, catch, landing, swim and climb. Check disconnected geometry,
compression, clipping, paw slip and export joint/clip parity. Record exact
master/GLB hashes, frame and camera, and independently review renders.
No numeric anatomical range is asserted here. No asset promotion, runtime
model replacement, collision change, or production authorization.


## Increment 2 — exact exporter rest skeleton and bind validation

Baseline: `7adf3218eb663af4ff638bd399861247b8ea8e07`. The former review generator sampled the
pre-transform author skeleton, although the actual producer stretches the
neck and scales the head before Blender armature creation and clip solving.
Move the unchanged shared reach transform into the rig module; the producer
and standalone review use the same validated `export_skeleton()` helper.
The original `skeleton()` remains the sculpting/weighting interface.
The JSON report distinguishes the two spaces; its skeleton contact sheet
and per-frame joint diagnostics now use the actual producer export-rest
landmarks (still in author axes, not Blender or glTF coordinates).
It does not load the committed GLB or claim evaluated mesh acceptance.

Validate the actual body, fur-card and detail weight matrices and vertex
counts immediately before Blender binding. Reject invalid matrices rather
than letting missing or non-normalized influences silently affect export.
Existing four-weight reduction, bone names, rest transform, authored clips,
geometry and collision remain unchanged. No independent digit controls or
corrective shapes are introduced. The new tests cover the export transform
and every authored frame on the transformed skeleton. Exact-head Blender
render/export and evaluated skin deformation evidence remain separate.
