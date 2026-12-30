# PB-01 — Regional anatomy evidence and torso DEV reassessment

Follow-up to merged #582 and [registered static review](pb-01-static-anatomy-review.md), 29 December 2026. Branch base: `4f540f89085fdcc3829e12e3cddc46ab2e76fccb`. This is PB-01 advisory character-art evidence, not PB-12 independent acceptance or a review of a composed adult DEV master. No asset, runtime, rig, shader, animation, workflow or approval changes.

The [torso-v2 and head-v3 reassessment](pb-01-torso-v2-head-v3-review.md) records the subsequent exact-head matched evidence, recommends retaining the v2 torso direction and holding head-v3 from direct integration pending its corrected successor.

## 1. Evidence identity and inspection

Retrieved three existing original-project GitHub Actions artifacts. Independently computed each archive SHA-256, matched GitHub artifact metadata, checked exact file inventories and all manifest/report payload SHA-256 values. For the PB-12 archive, also verified every PNG byte count, decoded dimensions (18 full-body 768² and 18 regional 640²), and PNG integrity. For PB-02 both archives, checked the ten listed payload digests per report (eight images, master, GLB), and decoded the eight original images per variant for matched contact-sheet inspection. These are read-only inspections; neither editable master was opened in Blender.

| Evidence | Run / artifact ID | Archive SHA-256 | Manifest/report SHA-256 |
| --- | --- | --- | --- |
| Registered regional capture, #554 | [52610464598](https://github.com/wvsever/IceCrisis/actions/runs/52610464598) / 18183251274 | `d0618af2ae8a265eb733ca60c175f0f77bd801e2bc835bfa746eeb4092dd47f4` | `3763389c8b388684518bc749ec5fbb5cb0ba0cc327559470f857cededbbbf07c` |
| PB-02 regenerated baseline, #570 | [52614483018](https://github.com/wvsever/IceCrisis/actions/runs/52614483018) / 18184518074 | `75124b83a4075fb16f01542622fd8e7d27c8921fd96f61aa1f95d675c0c305fd` | `8a6c74876e1c48d47fcb5a1307c4b11b7d57dac44b41f6f5d76ac128e51d945e` |
| PB-02 regenerated torso-v1, #570 | Same run / 18183819437 | `d5402f097e1c29141337cc7790cb21711b146fc4c7e5473a4b5c6d7b907ff203` | `bfe0dba214322bd1fda4584b95356b0ee5d2b3f41b8bf6b5180b08e4ab325b4a` |

Regional artifact capture head `7f552b12d1d2e9f1387c8711bd5c61e38ef7ef0e`, original registered GLB SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a` (still the owner register value at branch base), Git blob `0cc7e963e7c670d392e41229bcacd0c257c468cc` in manifest. Six head images and twelve paw images inspected on original-model contact sheets. Regional profile `pb12-region-bind-neutral-v1`, Cycles CPU, 8 samples, imported bind/rest, no floor or animation. Paw profile uses 0.30 m orthographic framing; head and individual camera parameters are in the manifest. Do not equate this CPU appearance with current game rendering. Camera labels use the original filenames, including positive/negative X, not independently assigned anatomical side names.

The two PB-02 artifacts share capture head `e2f1b07ce2962a108b98198cc7f2d4505c92d0e4` and the producer review builder. Both are regenerated models, not the registered GLB and not integrated DEV/TST. Baseline GLB SHA-256 `b2255538f5a73a94149cc3313a3d85a3dd366e05280c0ee31ac47ae39a0a408e`; torso-v1 GLB SHA-256 `dc459b868de4632baadefeb2c3b6ad24fed4c339edaf00d32ff34ee58089a96b`. Both report 42,865 vertices, 55,504 triangles, 37 bones and dimensions 0.4203 × 0.7823 × 1.0971 m; these are reported builder facts, not recomputed geometry here. Equal counts do not prove vertex correspondence. Reviewed matched front, side, rear and three-quarter clay and coat contact sheets (16 originals). No cross-profile pixel comparison between PB-02 and PB-12.

## 2. Registered regional findings

Reassess prior PB01-V02, V05, V06 and V07. Record actual observation separately from anatomical interpretation. No verdict is assigned to the independent PB-12 case.

| ID | Original image witness | Observation | Recommended follow-up |
| --- | --- | --- | --- |
| PB01-R01 | `head-fur-off-front.png`, `head-fur-off-three-quarter.png`, `head-fur-off-side.png` | Rounded frontal cheek volume and downturned angular lip ends remain prominent; side profile is elongated. Crown merges continuously into the neck. | PB-03/04: refine cranial/jowl volume and lip corners together; preserve long muzzle and attachment fit. Existing head-v2 #576 is merged; head-v3 #601 is open at inspection. These registered images do not assess either. |
| PB01-R02 | All six head images, especially front and three-quarter fur-off | Small dark paired marks appear beneath the lower jaw/throat, also present with cards hidden. This is a visible discontinuity; cause unverified (mesh, material, shadow, or detail intersection). | PB-03/04/12: reproduce with clay, wire and material partitions at the same camera, inspect actual source/export, identify cause before editing. Do not classify as a mesh hole or remove arbitrary geometry. |
| PB01-R03 | Front and three-quarter head, both coat modes | Rounded small ears and distinct nostrils are recognizable; eye highlights and light brown iris appearance stand out. At this exposure no reliable optical or material diagnosis is possible. | Preserve useful landmarks; PB-04/10 compare exact local facial components, corneal/eyelid response across lighting, and ear cartilage. #603 is a proposed DEV experiment, not evidence for this asset. |
| PB01-R04 | All four `*-fur-on-underside.png` | Each visible sole shows five dark digital pad shapes, plus a larger central pad; the hind soles also show a separate rounded heel pad. The hind heel is longer in side view. | Refines V05: **five visible pad shapes per paw observed**, not verified five independently articulated toes or five distinct claws. Preserve front/hind distinction. PB-05/06 verify actual individual digit geometry, attachment and contact. |
| PB01-R05 | Four underside and outer-side paw views | Pad shapes have very regular, rounded boundaries and visually smooth dark surfaces; dorsal foot envelope in side views is largely continuous; claw tips project in front. | PB-05: refine pad transition and original surface detail without inventing exact Frost dimensions. At this resolution microtexture cannot be judged. PB-06 verify claw-root mapping; PB-07 evaluate actual loaded contact, not floating bind pose. |
| PB01-R06 | All four `*-fur-on-dorsal.png` | The view from above is dominated by body/limb coat cards; the intended toe and dorsal paw surface is not visible enough for digit separation review. Framing/camera-landmark validity is not a visibility witness. | PB-12: classify these four cases OCCLUDED / NOT ASSESSED (advisory mapping to existing missing-evidence vocabulary); add a fur-disabled oblique dorsal view with visible toe surfaces, or isolate reviewed limb geometry non-destructively and disclose isolation. Preserve true unmodified whole-body views. No automatic PASS from capture count. |
| PB01-R07 | Head fur-on versus fur-off; paw side and dorsal | Abrupt, pointed dark-root card transition to smooth face and lower limbs persists in stored CPU-rendered cards. | PB-08/09/10: evaluate exact rest-aligned groom and actual runtime coat independently. #556 merged; #585/#559 pending at inspection. Do not treat this as a diagnosis of the updated live shader. |

Use the same original filenames and hashes from the manifest for regression evidence. The two underside pad categories are descriptive observations of visible rendered shapes, not a zoological claim about exact pad segmentation. No actual loading, toe motion, sole microstructure, anatomical landmark distance or surface-force measurement was made.

## 3. PB-02 torso-v1 pair: qualified visual direction, not closure

Matched clay side and three-quarter show subtle torso contour differences; the high rounded croup, shallow-looking ribcage behind the shoulders and compact transition to the hindquarter persist. Front and rear views remain very similar at this framing. Coat views obscure some modest volume changes; compare underlying clay first. The reports have unchanged overall bounding dimensions; the earlier biological-reference-to-game scale issue is not resolved by this component. There is no basis to claim improved adult proportions merely because the GLB differs.

This corroborates the direction of PB-02's open #596 (rib cage and croup v2), not its implementation or success. Preserve v1 for comparison; request matched clay views and actual LM-T01/T03/T04/T05/T06/T07/T09 measurements at v2 or integrated revision. Avoid flattening the rump unnaturally or expanding the entire thorax to conceal a waist transition. Compare the ventral profile and shoulder-to-pelvis silhouette, then assess deforming stance. No exact L/H/K, anatomical centre of mass or 3D surface landmarks have been established by these images.

## 4. Integration review routing

Merged #546 authorizes DEV/TST/PRD lifecycle; #557 has recovered Linux baseline source with a different registered-pair identity. PB-11 #584 proposes a compatibility gate. These are distinct from an actual composed integrated adult master. No integrated source/runtime pair or TST nomination was verified in this inspection. The successful individual review runs do not establish mutually compatible head, torso, limbs, digits or groom.

| Previous finding | Evidence update | Required next witness |
| --- | --- | --- |
| V01/V02 | Head region captures sharpen the diagnosis, no closure | Integrated head and neck attachment; mouth/eyes and clay/wire from same revision, not just head-v2/v3 standalone envelope |
| V03/V04 | Torso-v1 subtle; limb-v1 #575 merged source; no composed stance | PB-02/05/06 geometry plus rig and groom on same DEV master, common neutral pose |
| V05 | Five digital pads visible on each sole; dorsal evidence occluded | PB-05 #600/PB-06 #602 proposed load/digit experiments; verify actual four paw toe/claw binding and non-occluded dorsal/underside evidence; PB-07 loaded motion |
| V06/V07 | Stored card discontinuity, facial observations corroborated | Actual integrated rest-space groom, native renderer/lighting and local face evidence |
| All | No independently accepted model | PB-11 exact component closure, PB-12 independent S01–S06 and later motion/runtime cases; no PRD substitution |

The next review should bind the same immutable integrated master and GLB to all original rendered witnesses, anatomical measurement records and dependency identities. If component evidence is reused, state its different baseline and scope; do not aggregate individual passes into an integrated verdict. PB-12 remains responsible for case status and defects. This is an evidence-led advisory follow-up; #496 stays open.

No external photographic media retrieved, copied, embedded, committed or used for measurements. Browser-only Frost comparison still outstanding. No new biological ranges, asset changes, production authorization or independent acceptance claimed.
