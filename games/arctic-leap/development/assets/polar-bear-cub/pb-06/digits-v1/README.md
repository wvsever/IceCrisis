# PB-06.5 — individual digit rig v1 (DEV)

Pinned main: `796887d6e6b8f3e69891cfc69541d8cdc83593b1`. Original repository-licensed source.
Follow-up to #577; coordinated with PB-05 limb-v1 and paw-load #600,
PB-07 animation and PB-11 integration. The shared producer is unchanged.

Opt-in interface `1.1.0-dev.digits1` extends the existing skeleton with
20 independent child joints (five medial-to-lateral on each paw).
Legacy aggregate fingers/toes joints, rest landmarks and animation clips
remain intact. Digit roots/tips derive from the same existing sculpt
capsules and paw-space conversion as the original mesh. These coordinates
are artistic controls, not measured adult osteology.

Each digit exposes flexion and outward splay controls in radians, with
provisional DEV range guards. Zero controls exactly inherit the aggregate
joint transform. The experimental weight transfer retains aggregate mass,
protects ambiguous webbing and proximal roots, skips fifth-influence rows
and does not introduce sub-threshold traces. Pads inherit nearest skin
weights as in the original producer; original claws are mapped to their
individual digit joint using the existing ordered generator. The DEV
builder explicitly opts in without changing shared validation contracts.
The ten canonical clips retain neutral digit controls; PB-07 owns any
future load-dependent motion curves.

## Reproduce

From this directory with NumPy:

    python -m unittest -v test_digit_rig

From a clean checkout, with pinned Blender 4.5.14:

    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --out /tmp/pb06-digits

Replace HEAD with the exact full SHA. Generates original DEV master and GLB
outside the repository, reports file hashes, transfer statistics and
neutral/flexed skeletal endpoints. The report is not evaluated surface
deformation or contact evidence. The master has individual editable bones;
review neutral/posed claws, webbing, pad embedding, clipping and contact
against a same-revision aggregate baseline. Coordinate PB-05's separate
load map to avoid double-applying splay. PB-11 must reconcile the experimental
joint inventory with runtime, export, rig/groom and animation contracts
before integration. No binary, tests, Blender execution, visual acceptance
or approved asset replacement claimed at submission. No TST/PRD change.
