# PB-11E.1 — first integrated DEV review build

Pinned inspection: main `d6c772b600fdba69cf067979498cd795f6d5fd79`. #584 is merged. DEV manifest revision is null; TST/PRD are not populated by this increment. The recovered Linux master in PB-11C remains an immutable historical reference, not the current approved Windows master. This build regenerates two matched drafts from the same exact checkout; it does not claim to edit or recover that approved master.

## Composition

- Apply PB-02 torso-v2 `adult_body_profile.py` (Git blob `fff687167ce6686fe94e89e25b58323d028c5754`) to the procedural field before meshing.
- Apply PB-06 shoulder-weights-v1 `shoulder_weights.py` (Git blob `b681233b0ab7683c8941289f812a95ebcef9ad37`) to the resulting body weights in author A1 coordinates. Existing producer generates the associated coat and face, skin, textures, rig and all clips.
- Preserve the standard producer export pipeline, no direct geometry transplant, no changes to shared producer source. This proposal is a coupled body/weight integration experiment, not evidence that the torso or shoulder geometry has passed independent review.

## Deferred until reconciled

PB-03 head-v3 acts on a dense quad envelope and its audited displacement fraction; direct application to the runtime mesh would lack correspondence and facial seam proof. PB-05 limb-v1 was designed against torso-v1; the torso-v2 ventral gate overlaps part of the limb-v1 domain (Y .265–.33 and X .045–.085 in author metres). Review joint boundary and combined offsets before enabling both. PB-04 whiskers, ear cartilage and corneal optics need head/rig/material attachment review; PB-05 paw-load, PB-06 distal joints/digits need explicit rig/motion compatibility. PB-08 groom review is diagnostic; existing merged producer grooming is regenerated, not a transplant of a separately accepted coat. PB-07 motion remains the existing producer implementation. PB-09/10 runtime shading and lighting are distinct from source assembly. No claim that all PB contributions are integrated.

## Reproduce

The path-scoped, read-only `Arctic Leap PB-11 integrated DEV review` workflow uses checksum-pinned Blender 4.5.14 and GitHub Free CPU runners. It generates an unmodified regenerated baseline and integrated variant, records actual SHA-256 values for input code and output source/runtime, verifies fresh-process GLB equality, creates local canonical descriptors and calls the existing structural validator and PB-11D comparison. Compatibility exit 2 is retained as review-required, not cleared; exit 1 fails the workflow. The artifact includes the two actual source/runtime pairs and receipts if generated. It writes no Git refs, stages, candidate paths in the repository or release packages. Failed/incomplete artifacts are not integrated candidates. No new required branch protection checks.

Run manually from a clean checkout outside repository output paths:

```sh
HEAD_SHA=$(git rev-parse HEAD)
for variant in baseline integrated; do
  blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 \
    -P games/arctic-leap/factory/pb11_assemble.py -- \
    --expected-head "$HEAD_SHA" --variant "$variant" --out "/tmp/pb11/$variant"
done
npm --prefix games/arctic-leap/factory install --ignore-scripts --no-audit --no-fund --package-lock=false
python3 games/arctic-leap/factory/pb11_qualify_assembly.py --head "$HEAD_SHA" \
  --root /tmp/pb11 --blender /verified/blender
```

The Python verifier is run on trusted generated drafts only, not untrusted downloaded Blender files. Fresh re-export and structural validation are not full sandboxed source inspection, posed deformation, seam agreement, visual acceptance or gameplay determinism. Exact-head results are pending; no Blender execution or new binary asset was performed during authoring. Obtain and inspect actual generated outputs, preserve exact bytes through the established DEV lane, then create a separate ENV-01 record bound to the committed source/runtime snapshot. Do not set DEV pointer before genuine integrated output exists. Do not nominate TST until applicable technical checks are evidenced, and do not populate PRD or replace owner-approved runtime bytes.
