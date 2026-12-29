# PB-02 torso v1 — isolated adult female body refinement

Baseline main: `1b8f8669472e66f41083f61b3efdb5d02eb27015`. Source-only original contribution using the [development asset lane](../../../../../AGENTS.md). No runtime or production asset replacement. Existing producer still describes a juvenile; its distance field, mesh generation, rig and original authored assets are retained. The bounded field delta expands the thorax, scapular plate, loin and pelvic mass, and reduces dorsal neck-root bulk. It is intentionally conservative and does not change overall scale or head/limb/rig anchors. Actual artistic improvement is **unverified**. Coordinates are authored, not zoological measurements or a reproduction of Frost.

The offset operates in producer author-space (metres, Y-up, +Z forward after subtracting SHIFT); exactly zero at y <= .33 or >= .75, z <= -.36 or >= .30, and |x| >= .25. Those are conservative proposal boundaries, not yet agreed anatomical seam contracts. Meshing/decimation may still change vertex correspondence globally. PB-03/PB-05/PB-06/PB-08 must review actual regenerated topology, skinning, deformation and groom compatibility before PB-11 integrates. No shared producer file edited; concurrent PB-06 #524 touches bear.py, PB-11 #532 investigates the actual registered baseline, and PB-12 #529 develops independent visual review. Do not equate current procedural output with exact registered GLB.

## Reproduce

From this directory, run `python -m unittest test_body_profile.py` with NumPy. In a clean checkout using Blender 4.5.14, run each variant in a separate process (replace HEAD with actual full checkout SHA):

    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --variant baseline --out /tmp/pb02-baseline
    blender -b --python-exit-code 1 --python build_review.py -- --expected-head HEAD --variant pb02 --out /tmp/pb02-candidate

Each run is designed to generate an editable master, GLB, four fixed-angle clay and coat views and file hashes. Review the clay body before the coat. Record exact original approved GLB hash separately; regeneration is not original-master recovery. Compare views, inspect topology and weight bindings, validate GLB/clip/contact contracts, re-export in a fresh process, and record independent review. No Blender execution or actual render evidence is supplied in this source-only increment. Preserve the actual binary outputs only after lossless verified transfer to a separate scoped development revision; no placeholder files. Reference observations follow adult-polar-bear.md (F01–F05 external links only); no images copied or stored. Contributor: repository PB-02 workstream; original procedural code under repository license.

## Exact-head review CI

The dedicated `Arctic Leap PB-02 body review` workflow runs on scoped changes and manual dispatch, using two CPU-only jobs and the existing checksum-pinned Blender archive. Each generates one original editable master, runtime draft and eight matched PNGs with fixed CPU Cycles settings. The final job checks revision, inventory, SHA-256, file headers and different GLB hashes. These are review-only Actions artifacts, retained 30 days; no publication or acceptance. A header/hash check is not full mesh, image-content or animation validation. Use manual dispatch after integrating changes outside PB-02 to review the resulting producer version.
