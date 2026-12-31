# PB-05 — adult female distal anatomy, first sculpt increment

Pinned baseline: 0921502765c35076bc4a98b46bc9ed50f2953340. The current producer is still derived from juvenile author-space dimensions; the approved runtime bear is a different, hash-pinned GLB generated at an earlier revision. This PR changes original procedural geometry only, not the approved model or its publication status.

## Anatomical intent and evidence

[Adult art direction](../../games/arctic-leap/docs/adult-polar-bear.md) supersedes juvenile appearance. [Cochrane Polar Bear Habitat](https://www.polarbearhabitat.ca/post/_feet) describes short dark claws, five digital pads, broad palmar/plantar contact surfaces, papillae and interdigital fur. [San Diego Zoo Wildlife Alliance](https://ielc.libguides.com/sdzg/factsheets/polarbear/characteristics) describes broad five-toed feet and textured soles. These are species-level sources, not measurements of Frost. Links only; no external image stored, copied or used as texture data. Actual same-age Frost paw photographs were not verified in this increment.

The prior skin field already distinguished forefoot and hind heel and included five digits; its smooth unions tend to obscure digit landmarks. Add restrained dorsal knuckle volumes and interdigital valleys, tapered to zero on the sole and before the distal tip. Add shallow carpal and hock narrowing above the sole. Preserve the existing larger hind heel, local pad and claw layout and all rest joint positions. The control dimensions are original artistic parameters rather than calibrated adult measurements. The neutral geometry is not proof of weight-bearing biomechanics or independent toe articulation.

## Proposed coordination contract (pending agreement)

- PB-02: retain proximal shoulder/elbow/hip/knee attachment volumes; the added contour correction is limited to author-space Y below 0.225 m. Final adult overall scale and proximal proportions remain pending.
- PB-06: use current SHOULDER, ELBOW, WRIST, HIP, KNEE, ANKLE, FBALL/FTOE and HBALL/HTOE in bear_rig.py, with SHIFT and mirror conventions unchanged. Existing paw/fingers and foot/toes joint chains are preserved; individual toe flexion/spreading requires coordinated future rig and deformation work, not new joints here.
- PB-07: preserve existing authored contact planes, clip timing and collision. Evaluate crouch, launch, loaded landing and recovery for pad penetration, toe compression and contact stability; no gameplay authority change.
- PB-11: use exact-revision source generation and approval gates. Do not copy this candidate over the approved runtime GLB. PB-08 should retain short dorsal and interdigital fur, avoiding fur that hides digit contours.

## Review checklist

Existing exact-head producer CI generates and structurally validates Blender/GLB assets. New tests cover relief bounds, sole preservation, distal localization and the existing heel attachment guard. Inspect original renders at matched camera/exposure: neutral whole-body side, front/rear three-quarter, close-up dorsal paw, plantar view, side wrist/hock, flexed crouch and loaded landing. Check five distinct digits, roots of all claws, pad embedding, no deep web clefts, no joint pinching, and no contact-plane drift. Inspect fur-off first, then fur-on. Record base and new build hashes, actual renders and pose evidence; neither successful tests nor the authored field alone establish artistic acceptance. Blender execution, close-up renders, post-decimation and posed mesh inspection remain outstanding at submission. No production publication, canonical model integration, independent review or new runtime approval is claimed.
