# PB-06.6 — Pose-specific corrective deformation v1 (DEV)

Pinned main: `402acb03a153bbd31aeb2a61e7c66e3b56497416`. Original repository-licensed source.
Follow-up to #602; isolated from existing shoulder, distal and digit
components. PB-05 #625 owns paw load/claw review, PB-07 owns motion,
PB-08 owns groom behavior, PB-11 owns assembly and PB-12 independently
qualifies the integrated candidate.

Linear-blend skinning can contract the surface around a bent joint. This
experiment estimates a localized radial correction from the polar rotation
of the adjacent-joint weighted matrix, maps the desired posed displacement
back through the full skinning Jacobian, and creates a bounded rest-space
shape key. It uses actual post-reach rest landmarks, existing weights and
exact authored pose transforms. The ten bilateral shoulder, elbow, stifle,
carpal and hock pairs are considered; the strongest envelope wins per
vertex. Disconnected pivots and ill-conditioned blends are excluded.
Displacements are capped at 8% of the shorter adjoining bone length,
with fades near the midline, sole and remote anatomy. This is a conservative
artistic experiment, not a measured biological limit, muscle simulation
or demonstration of volume preservation.

## Reproduce

From this directory with NumPy:

    python -m unittest -v test_corrective_shapes

From a clean checkout with pinned Blender 4.5.14, replace HEAD with exact SHA:

    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --clip land --out /tmp/pb06-corrective-land

Repeat with walk, run, crouch, launch and climb using distinct output
directories. The builder regenerates the current producer master and
selects peak relative rotations per joint and clip. It creates separate
zero-default shape keys on body and fur-card objects for unique peak frames.
The report records all ten clips' peak witnesses, source and file hashes,
and CPU displacement summaries. The generated master is rest-positioned;
for review, activate only the corresponding original clip and frame,
switch armature to POSE, compare key value 0 versus 1, and reset all
keys before moving to another frame. Never blend unrelated keys. These
are manually reviewed pose-specific shapes, not a runtime activation
system. No drivers, automatic interpolation, glTF morph export or
animation choreography are introduced.

Inspect matched fur-off and fur-on loaded poses, compression, muscular
silhouette, surface intersections, strain, fur roots and adjacent seams.
The detail mesh is untouched and the low sole band excluded; pad/skin
embedding and claw clearance nevertheless require actual evaluation.
Independent per-object correction may not preserve individual groom roots
exactly. Compare Blender-evaluated surface metrics and visual evidence
against baseline before integration. Recompute on the exact PB-11 integrated
mesh with coordinated weights/rig and agreed motion controls; do not
reuse these shape keys across topology revisions. No Blender execution,
regression test run, generated master, visual evidence or runtime
qualification is claimed in this source-only revision. No TST/PRD change.
