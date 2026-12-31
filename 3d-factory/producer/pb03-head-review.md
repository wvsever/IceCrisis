# PB-03 — adult female head envelope, review increment

Status: **experimental / not accepted / not published**. Base inspected:
`0921502765c35076bc4a98b46bc9ed50f2953340`. Governed by [adult polar bear specification](../../games/arctic-leap/docs/adult-polar-bear.md)
and [owner-approved model exception](../../games/arctic-leap/docs/owner-approved-models.md).

## Observations and decision

The inspected source `bear.py` has a juvenile SKULL loft, smooth union of neck,
cheek, supraorbital ridge and ear, fixed orbital and nostril recesses, and a
post-authoring `reach` transform with 1.09 head scale. `bear_face.py` supplies
the lip cut, eyelids, nose and mouth lining; `bear_rig.py` supplies joint and eye
coordinates. These are source observations, not visual inspection of the shipped
GLB or a Blender master. The approved runtime bear was built from 0efb55e;
the current producer is not demonstrated to reproduce that exact asset.

Do not globally rescale the head or move attachments in an isolated PR. The
new review-only field refines the forehead, temple, nasal bridge, upper muzzle
and mandibular underside using bounded compact signed-distance offsets. No
unique individual features, asymmetry or dimensions are inferred from Frost.
The values are provisional artistic hypotheses, not zoological measurements.
The underlying existing mesh-generation and mouth-cut machinery remains intact.
The new callable is deliberately not enabled in the canonical build.

## PB-02 / PB-04 / PB-11 interface proposal

Coordinates below are author metres before SHIFT (0,0,-0.10) and the existing
reach transform; +Y up, +Z forward, +X left. Both sides are mirrored.
PB-01 must review the anatomical direction before any integration.

| Interface | Existing reference / unchanged boundary |
| --- | --- |
| Neck / PB-02 | Field correction zero at z <= .365 or y <= .555; smooth taper to z .410 and y .580. Nape joint at (0,.645,.355). |
| Eye / PB-04 | EYE=(.0452,.6899,.4960), radius .013; correction zero within .026 m, taper to .045 m. Preserve optical frame and blink pivots. |
| Ear / PB-04 | Existing ear field center (.089,.726,.346), zero within .034 m, taper to .055 m; ear bone root (.072,.710,.349). |
| Nose / PB-04 | Existing nose center (0,.6695,.608), zero within .034 m, taper to .050 m; keep nostril opening and separate nose field. |
| Mouth / PB-04 | Existing mouth(z), lip corner z=.503, jaw pivot (0,.630,.445); zero correction within .008 m of lip height for z >= .483, taper over .012 m. |
| Assembly / PB-11 | Use the same SHIFT and reach on all parts; no new bone, asset ID, rig or material contract. |

These clearance masks are conservative mathematical interfaces, not proof of
physical fit. Do not approve the candidate without testing the actual eyelids,
nose, ear bases, mouth closure/opening and the skin/neck seam. PB-02 owns the
torso and below-neck region; PB-04 owns the final attachment assets; PB-11 owns
canonical assembly. No exclusive claim or agreement by another agent is asserted.

## Evidence procedure

From the repository root, with the established producer dependencies and Blender
4.5 installed:

```sh
python -m unittest discover -s 3d-factory -p test_pb03_head.py
blender -b -t 2 -P 3d-factory/producer/pb03_review.py -- \
  --revision "$(git rev-parse HEAD)" --out /tmp/pb03-review
```

This produces matched 1600x1600 front, side and three-quarter clay and wire
views of both procedural skin envelopes (12 PNGs) and mesh counts. It excludes
fur, materials, facial attachment objects, skin weights and posed deformation.
Render output is review evidence only; do not publish as a candidate.
The renderer now rejects stale revisions, dirty tracked checkouts and nonempty output directories. It uses pinned Blender 4.5.14 and CPU Cycles with fixed neutral lighting. Inspect screenshots at full resolution,
including silhouette, eye socket, jaw, muzzle and neck transition. Quad wire
views diagnose the raw field sampling, not production facial edge loops.

## Reference handling

Use the F01/F02 captioned 2013 sources and F04 gallery candidate in the
[merged reference catalogue](../../games/arctic-leap/docs/adult-polar-bear.md#external-photographic-references-links-only).
F04 identity/capture year is unverified. External hyperlinks only, no embedded
images, frames, downloads, photographic mesh reconstruction or pixel matching.
No direct photographic comparison is claimed by this increment.

## Open acceptance gates

- Actual editable master and approved GLB inspection, matched fur-off and
  fur-on views, and independent adult-female anatomy assessment.
- Execute the Blender renderer; inspect generated images and wireframes.
- Inspect and refine actual facial topology around eyes and mouth, compare
  deformation, skin weights and separate attachment geometry in poses.
- PB-01/PB-02/PB-04/PB-11 interface agreement and adult proportion/neck/rig
  coordination; do not move landmarks until the group agrees.
- Preserve the production stop; no candidate publication, runtime replacement,
  acceptance receipt or exact-head visual pass is asserted.

## PB-03 exact-head CI increment

The dedicated [head review workflow](../../.github/workflows/arctic-leap-pb03-review.yml) runs only for PB-03 implementation/test/workflow changes or explicit dispatch. Dispatch again after changes to shared producer dependencies before relying on old evidence. It does not replace existing required checks or build canonical candidates. The report binds the actual clean checkout, render profile, mesh counts, PNG byte lengths and SHA-256. The verifier rejects missing/extra, stale, malformed, wrong-size and byte-identical paired artifacts. PNG validation is structural, not a decoded visual or anatomical assessment. Artifacts remain review-only and are not runtime or editable-master evidence. The review script now uses the repository's CPU Cycles approach instead of relying on a headless graphics context. Actual render success and independent visual inspection must still be recorded from the run.
