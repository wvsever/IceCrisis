# PB-04 — facial-detail source iteration

Status: draft source refinement; no artistic or runtime acceptance. Base inspected: `0921502765c35076bc4a98b46bc9ed50f2953340`. Target: original adult female polar bear as specified in [adult-polar-bear.md](adult-polar-bear.md).

## Changes and boundaries

- Unlit deterministic dark-brown iris albedo, with finer radial variation and no painted catchlight. Preserve round pupil, dark limbus, restrained sclera and existing UV parameterization.
- Refine corneal tessellation without changing the existing optical axis, radius envelope or centre. Refine nose surface sampling while retaining the existing final nose triangle target and signed-distance cavity.
- Darken the rhinarium and vary its roughness and fine relief locally around nostril rims. Keep interior occlusion, high interior roughness and nonmetallic packed ORM. The local nose branch in bear_coat.py does not change fur or paw formulas.
- Existing runtime eye presentation uses the opaque dielectric clearcoat approximation in bear-anatomy-materials.ts. This is not physical corneal transmission/refraction; do not claim it as such. The approved runtime model still contains its previous texture until a replacement is explicitly approved.

## Coordination and attachment interfaces

PB-03: current source uses author-space metres, x lateral, y up, z forward; SHIFT, EYE and EYE_R in bear_rig.py, optical basis GAZE/OUT/UP in bear_face.py. The head's final reach transform is applied by bear.py. No adult head attachment revision was confirmed at this base. Preserve eye placement, eyelid pivots and closed angles, mouth(z), LIP_CORNER and nostril(q) interfaces; re-evaluate all of these against PB-03's actual adult geometry before integration. Ear bowl and root currently belong to the continuous skull field and its existing ear joints. Do not edit them independently until PB-03 supplies the agreed interface.

PB-08: keep fur boundaries and follicle treatment unchanged in this iteration; coordinate the short exposed-skin transition after the adult head is available. Existing whisker-spot treatment is not new strand geometry.

PB-09: qualify real eye reflections and nose response under the shared lighting pipeline; no new light source, environment map, shader override or transmission pass is introduced here. PB-11: integrate only after actual adult attachments, independent review and authorized publication. Do not replace the approved GLB or change its hash record in this PR.

## Evidence still required

Run the pinned Blender 4.5.14 producer for polar-bear-cub outside the repository following [producer.md](producer.md). Run the focused source checks:

```sh
blender --background --python-exit-code 1 --python games/arctic-leap/factory/producer/test_pb04_face.py
```

Record exact source revision, generated master and GLB hashes, geometry/material counts, eye/lid and nostril intersections, and validator output. Compare original before/after model renders at identical camera, exposure, distance and pose. Required original-render review matrix:

| View | Lighting | Inspect |
| --- | --- | --- |
| Front and three-quarter, open eyes and blink | Neutral diffuse daylight | Small eyes, natural dark brown iris, dark pupil, lid seal and tear-duct area |
| Profile and muzzle macro | Side illumination | Restrained moving specular highlight, nose silhouette and cavity, continuous lips |
| Ear and muzzle | Neutral daylight | Natural bowl and fur transition, no visible seams |
| Actual gameplay close-up | Representative WebGPU and supported fallback | Eye readability, bounded gloss, no plastic appearance, stable specular highlights |

Use linked external references F01/F02 and candidate F04 in the adult specification only in the original browser pages; identity/date uncertainty for F04 remains. The references were not visually compared against new renders in this iteration. No third-party photos, captured frames or image-derived assets belong in the repository or CI. Record qualitative observations against link IDs, not copied imagery. 

Not performed in this session: pinned Blender execution, focused tests, source export, close-up renders, actual WebGPU comparison, visual assessment of adult head, ear/tear-duct/whisker geometry changes, or physical corneal refraction. These remain open, not accepted. The production stop and exact-file owner exception remain in force. This document and source changes are review-only and not a production candidate.

## Periocular follow-up (29 December 2026)

Base: `7adf3218eb663af4ff638bd399861247b8ea8e07`; PR #497 is merged. The eye budget adjustment on main is retained (16 rings, 27 segments). The PB-03 review branch is already ancestral to this base, but the inspected producer still uses the original eye and ear landmarks. Do not treat this as an approved adult master.

This iteration gives the fixed eye rim and articulated upper/lower lids one medial-to-lateral UV convention. A narrow, spatially varying lower-roughness region represents the moist eyelid margin, strongest near the medial corner; the surrounding skin remains comparatively matte. The shared atlas now samples texel centres and assigns every texel to one cell. These changes do not introduce new triangles, material slots, joints, texture sizes, runtime effects, or external images. This is a material approximation of the tear corner, not anatomical tear-duct geometry or simulated tears.

The focused tests additionally check full atlas coverage, nonmetallic packed ORM, relative roughness, shared lid UV range and finite geometry. Execute the pinned Blender command above on the exact PR head; no execution or close-up render was available in this session. Review a neutral and side-lit open/closed eye pair before accepting the aesthetic effect. Verify the effect on both eyes and both qualified rendering backends after the original master has been regenerated. The approved runtime model is unchanged. Ear and whisker geometry remain separate follow-ups after the adult attachment and grooming interfaces are confirmed.
