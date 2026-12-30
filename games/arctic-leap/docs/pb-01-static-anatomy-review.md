# PB-01 — Registered bear static anatomical observations and DEV review priorities

Inspection: 29 December 2026. Branch base: `dda234184de01e7590cde83c5d629947e6a46ffb`. Follow-up to [PB-01 anatomical standard](pb-01-anatomical-standard.md), [landmark handoff](pb-01-landmark-handoff.md) and [measured registered baseline](pb-01-registered-baseline.md) (#553). This is an advisory character-art review of **original project renders**, not PB-12 independent acceptance, a photograph comparison, an inspection of the integrated DEV master or permission to replace the owner-registered model.

The [regional anatomy and torso DEV reassessment](pb-01-regional-dev-reassessment.md) adds verified close-up findings, including five visible digital pad shapes on each sole, occluded dorsal views and a matched torso-v1 review. It supplements this historical record without altering its original evidence scope.

## 1. Evidence receipt

| Field | Verified value |
| --- | --- |
| Source capture | [PB-12 static run 52594259012](https://github.com/wvsever/IceCrisis/actions/runs/52594259012), from PR #529 |
| Capture head | `5346ac183878974938bbce64949639e31969105a` |
| Artifact | `18175599326`, `pb12-static-5346ac183878974938bbce64949639e31969105a` |
| ZIP SHA-256 (recomputed, matches GitHub metadata) | `1866d81a425bd12945e7ce1fdcd27ce7b22d5e9df8985a56e6ee1e29b42dd515` |
| Manifest SHA-256 (recomputed) | `da14095839a7d4d9859b8645c12632e5a6625879c70a82e1ea29999e016bf6` |
| Registered GLB SHA-256 (manifest and current register) | `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a` |
| Git blob (manifest and current main contents API) | `0cc7e963e7c670d392e41229bcacd0c257c468cc` |
| Profile | `pb12-static-bind-neutral-v1`; Blender 4.5.14 LTS, Cycles CPU, 8 samples, seed 0, AgX, exposure 0 |
| Framing | Orthographic, 1.6 m scale, 768 × 768, centre (0,-0.045,0.4) in Blender frame |
| Pose | Imported bind/rest; no floor, animation or gameplay |
| Files | All 18 original PNGs (6 directions × clay, fur-off, fur-on), each verified against manifest byte count and SHA-256; decoded and verified at 768² |

Retrieved the existing GitHub Actions artifact, independently recomputed its ZIP and manifest digests, and validated each of the 18 PNGs before inspection. Inspected all views on an original-model-only contact sheet and selected full-resolution images (clay-left, fur-off-front, fur-on-front-right). These temporary local views are not committed. Main was rechecked: the current registered model blob is identical to the captured model. The capture head is historical, not the current main checkout; identity is established for the unchanged GLB, not for current renderer, LODs, animation, or game build.

The labels below use artifact filenames, not an independently established anatomical side mapping. Read the actual camera matrices from the manifest when annotating left/right. Fur-off disables the stored card geometry; it does not strip baked coat detail from body materials. Clay is the geometry diagnostic, not skin colour. Fur-on captures the stored Blender/GLB card appearance, **not** the live TSL/WebGPU shell, lighting or weather implementation. The low sample count and fixed neutral profile limit optical conclusions. The registered baseline remains smaller in export metres than the proposed life-size scale; do not infer anatomy from absolute size or prescribe a scale factor.

## 2. Observed strengths to preserve

- Side and three-quarter views show an elongated anterior silhouette, relatively small lateral ears and short tail rather than an anthropomorphic body. A long neck is already suggested; avoid shortening it to solve the head/neck junction.
- Fore and hind paws have visibly different profiles; the hind heel extends posteriorly and the forepaw presents a broader supporting end than the narrow wrist. Preserve this distinction and the visible claw details.
- Paired eyes, dark nasal region, rounded ear outline and a closed-mouth line are readable in the fur-off front and three-quarter views. Retain the useful existing detail where feasible; avoid wholesale replacement solely to change one region.
- Torso and limb volumes remain continuous in the observed stills. Both side views exhibit broadly similar silhouettes. This is a qualitative observation, not a bilateral topology/skin validation.
- Fur-off and clay views expose shape without the heavy stored card coverage. Maintain a genuine fur-disabled diagnostic for the adult DEV comparison.

These are retention recommendations, not PB-12 case passes. No five-toe count, sole shape, material microstructure or actual loading was established from the whole-body views.

## 3. Prioritized anatomical and artistic observations

Priorities P1/P2 below are PB-01 advisory triage, not a change to the independent defect register. Observation = directly visible in these original renders; interpretation and remedy = proposed artistic direction from the shared PB-01 standard and its species-source context (S01/S03/S05/S06/S07; no newly inspected Frost photographs). No field measurements or individual animal likeness are inferred.

| ID / priority | Original render witness | Observation and proposed correction | Coordination / closure witness |
| --- | --- | --- | --- |
| PB01-V01 / P1 | clay-left/right, clay-front-left/right | In profile the head, elongated neck and chest form a largely continuous taper; the occipital/neck boundary and throat transition are indistinct. A long neck is useful but should have a readable cranial base, jaw underside and gradual throat-to-chest volume rather than a single rising wedge. | PB-02/03/04/11: same neutral pose, clay side + 3/4, landmark LM-N06/N08/N09/T01; preserve attachment frames and neck rig. |
| PB01-V02 / P1 | fur-off-front, clay-front, fur-off-front-right | The frontal head has a rounded crown, conspicuously full lower cheek/jowl contour and an almost downturned human-expression-like mouth silhouette; the side head is longer and less round. Refine skull/cheek width, muzzle plane and lip transition together, not just global head scale. | PB-03/04/11: same-scale front/profile/3/4 head crops, closed and open mouth, actual eye/ear/jaw fit; LM-N01–N08. Coordinate with open head-v2 #576; do not impose its unverified values. |
| PB01-V03 / P1 | clay-left/right, clay-front/right, clay-rear | The rump creates a prominent rounded volume and the dorsal back dips before the ascending neck; the shoulder/scapular transition is diffuse. The torso reads more compact and the chest/upper arms less differentiated than the intended mature female. Refine ribcage, scapula, flank and pelvis as connected volumes, without adding a permanent hump or changing collision. | PB-02/06/11: paired torso evidence from #570 when available, front/rear and both sides, wire/rig and loaded pose; LM-T01–T09. PB-01 will not assign withers from the highest silhouette point. |
| PB01-V04 / P1 | clay-front, fur-off-front, clay-left/right, fur-off-front-right | The forelimbs appear broad and relatively column-like from the front with abrupt widening at the feet; from the side the hind limb shows stronger bending than the forelimb. Define elbow, forearm and carpal contour and the stifle/hock transitions while preserving supported paw shape. Do not confuse visible lower-leg curvature with the skeletal joint positions. | PB-05/06/07/11: isolated limb-v1 #575, shared shoulder-weight work #549, evaluated pose and regional witnesses; LM-F01/F02/H01/H02. Assess paw contact in loaded motion separately. |
| PB01-V05 / P2 | fur-off-front/right, clay-left, fur-on-front-right | The feet have visible separated claw tips but broad nearly continuous dorsal toe masses. Whole-body views cannot establish digit count, heel/sole pad geometry, pad microtexture or distinct toe articulation. Avoid adding pronounced finger-like grooves simply to improve readability. | PB-05/06/12: regional crops (#554), soles and dorsal views, per-paw LM-P03/P04/P05; separate claw roots from skin and contacts. Check actual loaded crouch/landing for pad stability. |
| PB01-V06 / P1 | fur-on-left/right, fur-on-rear, fur-on-front-right versus matching fur-off/clay | Stored cards appear as long separated pointed flakes/locks with strong dark gaps and an abrupt transition to the smoother neck/head and lower paws. In rear and 3/4 views they obscure anatomical volumes. Aim for coherent dense undercoat plus fine regional guard hair with restrained silhouette disruption and smoother mask transitions. | PB-08/09/10/11: compare card/groom transition and actual runtime shell separately, same profile and pose; open #556 and #559 target related mechanisms. Retest day/night, wet/dry, close-up and gameplay. Do not conclude current WebGPU coat has this exact defect from this CPU render. |
| PB01-V07 / P2 | fur-off-front, fur-on-front-right | The visible eyes appear bright relative to the compact face and the nose/mouth contrast is distinct. At this resolution the exact eyelid, gaze, tear corner, ear recess and skin detail cannot be adjudicated. Do not infer the pupil/iris proportions or permanent expression solely from fixed lighting. | PB-03/04/09/10/12: use #554 head crops and #550 ear increment when available; matched lighting, face detail and articulated jaw/eyelid evidence. |

The most consequential static issues are skull/neck readability, adult torso and limb silhouette, and stored card appearance. Resolve shape on the underlying fur-off geometry first, preserve the useful attachment and paw details, then retest groom coverage. Do not enlarge all anatomy uniformly as a substitute for targeted sculpting. Review #576 head-v2, #570 body evidence, #575 limbs and the actual PB-11 integrated assembly rather than treating this older registered model as the latest component output.

## 4. DEV integration and acceptance handoff

The [DEV/TST/PRD lifecycle](polar-bear-lifecycle.md) is merged (#546). PB-11 #557 is recovering the Linux editable source and distinguishes it from the exact registered Windows-derived pair; the exact original Windows master is not established by this inspection. At initial reconciliation #570, #575, #576 and #554 were open; #545 and #549 were merged source components. No new integrated adult DEV master or frozen TST nomination was verified. Do not substitute regenerated or partial component geometry for the model described by this receipt, or compare independent components with different baselines as though they are one integrated character.

For the next integrated DEV review:
1. PB-11 records exact source/runtime SHA-256, component closure, neutral pose, coordinate mapping and biological/game scale decision. Keep this registered reference record intact even if the owner-approved model changes later.
2. Repeat a compatible neutral profile across the baseline and integrated DEV, but enlarge common framing if needed to fit both without clipping. If profile/scale differs, record incompatibility and recapture both; never compare independent auto-fitted silhouettes as absolute scale evidence. Generate the required elevated/rear 3/4 views if absent, plus full-resolution face/paws, wire/rig and actual surface landmarks.
3. PB-02/03/05/06 annotate the actual neutral fur-off LM points in the verified G frame and document the L/H/K and bilateral ratios, using the [landmark protocol](pb-01-landmark-handoff.md). The present bind-pose static images do not establish true neutral stance or any new anatomical L/H/K value. No point inferred from image pixels is a 3D surface measurement.
4. PB-08/09/10 compare the original fur-on static silhouette and the actual rendered runtime coat independently, with matched camera, lighting, profile and weather state. Use qualified material and GPU evidence; no claim that a better Blender card render proves a better live game.
5. PB-12 records its independent case results against the exact integrated revision (not this advisory note), checks the prior observations and the effect on every dependent pose/runtime case, and keeps missing evidence explicitly open. TST nomination and PRD selection follow the lifecycle; no release approval or acceptance receipt derives from this file.

The F01/F02 captioned 2013 references remain the primary visual target; browser-only human comparative review against them is outstanding. This review used no external reference photographs, downloaded frames, copied source pixels, or photo-derived measurements. Only the repository's original diagnostic artifact was retrieved. No new external photo reference, identity claim, or biological range has been introduced.

## 5. Status boundary

| Evidence | Status |
| --- | --- |
| Exact original artifact and 18 image hashes | VERIFIED |
| Static registered model shape and stored card appearance | OBSERVED (advisory findings above) |
| Surface landmark distances and integrated adult DEV proportions | NOT_MEASURED |
| Exact editable source recovery, component composition | NOT ASSESSED here |
| Actual Frost visual comparison | NOT ASSESSED |
| Regional sole/face, wire/skeleton, loaded deformation, locomotion | NOT ASSESSED |
| Runtime coat, GPU rendering, game scale, physical hardware | NOT ASSESSED |
| Independent artistic or production acceptance | NOT ASSESSED / not granted |

No model, shader, rig, animation, runtime, approval or workflow change is requested by this document. Keep #496 open. This is a specific evidence-based triage handoff, not independent review closure.
