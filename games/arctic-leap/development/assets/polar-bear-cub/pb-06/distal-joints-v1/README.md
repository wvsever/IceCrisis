# PB-06.4 — distal joint weight transition v1

Pinned main: `d6c3cec3b624586a8010218978797f51094c7bb6`. Original repository-licensed DEV component.
PB-05 #575 preserves current paw envelope and rig anchors while proposing
isolated limb geometry. PB-06 #549 is a separate shoulder component.
PB-11 owns assembly; this source-only revision is not an integrated bear.

The existing distal locality filter excludes foreign limbs, but does not
explicitly control the transition between forearm/paw and shin/foot.
This proposal blends only the existing mass of the adjacent pair in a
compact, mirrored envelope derived from their A1 rest landmarks. It preserves
toe weights, unrelated joint weights, midline, sole and remote geometry.
Rows requiring a fifth influence or export-pruned traces are skipped and
counted. No new toe or joint channels, IK changes, collision or motion changes.
These are experimental artistic controls, not measured adult joint limits.
The builder rebinds affected pads using the existing nearest-skin contract;
fur weights inherit from the corrected skin through the original producer.

## Reproduce

From this directory, with NumPy:

    python -m unittest -v test_distal_weights

From a clean checkout with pinned Blender 4.5.14, replace HEAD with exact SHA:

    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --variant baseline --out /tmp/pb06-distal-baseline
    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --variant pb06 --out /tmp/pb06-distal-candidate

The builder regenerates original master and GLB and records file hashes,
weight-transfer statistics and same-topology CPU linear-blend triangle-area
ratios for baseline/proposal at first, middle and last frames of all ten
authored clips. A1 weighting and post-reach R-space pose calculations are
separated. Ratios diagnose compression/stretch; they do not prove volume,
surface intersection, contact stability or visual improvement. No generated
outputs, Blender execution or independent review are asserted at submission.

PB-11 should evaluate this component on PB-05's exact integrated geometry
and with PB-07's actual poses. Inspect fur-off/on carpus, hock, pads and claws
in crouch, launch, loaded landing, swimming and climb; sample peak flexion
and contact transitions beyond the initial frame selection. Check evaluated
Blender and imported GLB against identical poses and provenance; compare
area strain, clipping, pad embedding and ground alignment. Preserve the
approved runtime model. No TST nomination, PRD promotion or production
authority changes.
