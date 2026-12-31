# PB-01 — Anatomical landmark handoff and measurement protocol (v1)

Baseline main: `7adf3218eb663af4ff638bd399861247b8ea8e07`, 29 December 2026. Companion to [PB-01 anatomical standard](pb-01-anatomical-standard.md) and [reference catalogue](pb-01-reference-catalogue.md); compatible with [adult bear plan](adult-polar-bear.md), [PB-06 rig interface](pb-06-rig-interface.md), [PB-11 integration](pb11-integration.md), and [PB-12 verification](pb-12-photorealism-verification.md). This is a proposed shared review contract, not executable ABI, a new skeleton, artistic acceptance or asset publication. PB-01 does not modify models, shaders, rigs or clips.

## Why this increment is needed

PR #498 is merged. At the pinned revision, the PB-03, PB-04, PB-05, PB-06, PB-08, PB-09, PB-10, PB-11 and PB-12 specifications or increments are present. Their merge does not demonstrate a complete adult development master. PB-03 documents provisional head envelope masks; PB-05 retains juvenile-derived author-space limb coordinates; PB-06 exposes author-space joint heads/tails; PB-08 documents pre-reach groom masks; PB-11 requires rest-model metres. A coordinate written in any one of these contracts must not silently be interpreted in another. The current producer's `bear.py` applies `reach()` to body vertices, fur cards, details and bone endpoints. This is not established to be a single uniform rescale. The adult targets in PB-01 apply to the actual evaluated final fur-off model, not to the pre-transform procedural controls. No geometry or exported bytes were inspected or measured in this increment; findings are source/document observations only.

PR #520 permits ordinary isolated development assets; read the current [development lane](../AGENTS.md#development-asset-lane-owner-directed). PB-11 remains the assembly owner and PB-12 the independent reviewer. Production acceptance and owner approval of exact runtime bytes remain separate. This protocol may be used for original development models without a production receipt. Never use development paths for shipped or authoritative candidate assets.

## 1. Coordinate chain and provenance

Use these labels in the PB-01 handoff; they name review spaces, not new runtime interfaces.

| Space | Meaning | Required evidence |
| --- | --- | --- |
| A0 | Original procedural coordinates before SHIFT, in metres; +X anatomical left, +Y dorsal/up, +Z anterior/forward | Producer revision and field/constant definition |
| A1 | Shifted author coordinates, after the current `bear_rig.at()` / SHIFT operation, before reach | Exact producer and rig revision; SHIFT value at that revision |
| R | Post-reach rest model coordinates, before any Blender/export axis conversion | Actual revision-specific transform/function, geometry and joint endpoint mapping |
| B | Actual Blender evaluated object/world rest geometry and armature transforms; document axes and units | Master digest, object transforms, applied/unapplied scale, evaluation mode and export conversion |
| G | Final imported rest model coordinates, in metres; PB-11 expects right-handed +X left, +Y up, +Z forward | Exported GLB digest, node transforms, units and orientation witnesses |
| W | Evaluated posed/world or floe-local positions used for contact or gameplay | Exact clip/time or simulation tick, skinning, relevant transforms and surface identity |

At the inspected revision SHIFT is (0,0,-0.10) m. Read it from the pinned source rather than hardcoding it into future evidence. Some values in `bear_rig.py` already incorporate SHIFT; do not apply SHIFT twice. Likewise, a local non-linear reach transform cannot be replaced by multiplying all distances by the same factor. Measure transformed endpoints and final surface geometry. Do not mix post-reach mesh and pre-reach joint points, or transform a length instead of its endpoints. Use the actual Blender/glTF matrices and verified axis conversion, not presumed interchangeability between author and exported coordinates. Record normalized axis witnesses (nose toward +Z, left paw toward +X relative to right, dorsal direction toward +Y), bilateral labels and ground origin independently; a mirror or wrong axis fails the coordinate witness even if bounding-box extents match. Preserve negative coordinates and units; never infer scale from screen pixels.

Rest-pose reporting must specify whether rig bind/rest and authored neutral stance coincide. If they differ, record each separately and derive measurements in the explicitly evaluated neutral stance. The runtime world transform and gameplay capsule are not anatomical measurements. Pose comparisons must use a consistent pose and model frame with no unrecorded world translation, scale or tilt. Re-evaluate the chain if any source, rig rest geometry, reach mapping, export or loaded asset identity changes.

## 2. Landmark-to-interface crosswalk

The named source joints below were inspected in `3d-factory/producer/bear_rig.py` and `bear_rig_contract.py` at baseline. Source-space semantic mapping is proposed; an actual exported endpoint must be witnessed in the integrated asset before using it as a measurement. `.L` and `.R` are producer bone suffixes; LM IDs keep the standard's `_L`/`_R` suffixes. Use `bear_rig_contract.landmarks(skeleton())` as the existing source of joint endpoints, never duplicate their numeric constants.

| PB-01 landmark(s) | Current source mapping or method | Mapping confidence / limitation |
| --- | --- | --- |
| LM-N01/N02/N03/N04/N05/N08/N09 | Evaluated fur-off nasal tip, nasal bridge, eye corners, cheek width, chin and throat | Surface observation required; eye centre and lid pivot are not eye corners; no source field centre substitution |
| LM-N06 | `head` head, shared with `neck2` tail | Joint proxy for occipital base; PB-03/06 must verify anatomical placement, not assume actual bone/skull identity |
| LM-N07_L/R | Surface ear insertion, use `ear.L/R` head as attachment aid | Ear joint position is not the measured external insertion |
| LM-T01/T03/T04/T05/T06/T07/T09/T10 | Surface withers, scapular contour, sternum, ribcage, lumbar, abdomen, rump and tail root | Fur-off mesh observation required; neither joint heads nor groom bounds substitute |
| LM-T02_L/R | `upperarm.L/R` head, shared with `scapula.L/R` tail | Shoulder joint proxy, not scapular surface |
| LM-F01_L/R | `forearm.L/R` head = `upperarm.L/R` tail | Elbow joint proxy |
| LM-F02_L/R | `paw.L/R` head = `forearm.L/R` tail | Carpus joint proxy |
| LM-T08_L/R | `thigh.L/R` head | Hip joint proxy, not outer rump |
| LM-H01_L/R | `shin.L/R` head = `thigh.L/R` tail | Stifle joint proxy, not hock |
| LM-H02_L/R | `foot.L/R` head = `shin.L/R` tail | Hock joint proxy |
| LM-P01/P02_L/R | Centroid of observed supporting surface patch in a specified stance | Contact observation required; `fingers`/`toes` heads are skeletal ball proxies only |
| LM-P03/P04/P05 | Five digit tips, pad/heel boundary, individual claw root/tip on each original mesh | Surface annotation required; aggregate `fingers` and `toes` are not five articulated digits |

For per-paw records use explicit fore/hind + L/R + digit 1–5 from medial to lateral (e.g. `LM-P03:fore.L:digit2`); record mirrored side labels as anatomical, not camera-relative. The same key may represent one point per toe/claw endpoint as appropriate. For pad boundaries supply a sampled closed contour or identify the particular landmark on the boundary and its sampling method. A contact region is not identical to the whole pad, fur underside or lowest mesh vertex. If observed only visually, mark a qualitative observation, not a measured contact centroid. `FBALL/FTOE/HBALL/HTOE` are aggregate rig endpoints and cannot establish five toe tips, pad area, or actual contact.

For cross-owner attachment checks, PB-03/04 own facial attachments (including existing jaw hinge, orbital frame, eyelids and ear roots); PB-02 owns the below-neck contour; PB-05/06 own distal mesh/joint interfaces; PB-08 binds region masks against exact rest topology. Use PB-11 seam and attachment contracts and agreed tolerances. No new required bones or material/UV changes arise from the crosswalk. A proxy mapping mismatch requires an explicit reviewed migration, not arbitrary movement of anatomy.

## 3. Measurement recipe

Evaluate the original model in neutral quadrupedal stance, on a documented ground plane, mouth shut, head relaxed forward, no animation step. Disable both visible fur-card geometry and runtime shell/groom effects for anatomical readings; retain all anatomical skin and detail objects. Measure fur-on envelope separately with the same pose and framing. Use the G frame (or an explicitly equivalent evaluated model frame) after verified transform application. Preserve measured landmark positions and methods so the values can be recalculated. Mark missing landmarks U; never substitute an unrelated bounding box or a bone by convenience.

- Define axes as unit vectors x (left), y (up), z (forward), ground height g in G. The base standard's projected horizontal L is interpreted for this neutral, symmetric stance as anterior-posterior span `dot(N01-T10,z)`. Report absolute horizontal XZ distance separately if lateral displacement is material; never substitute a diagonal or full mesh bounding-box length. L must be positive in the verified frame. This is an artistic project measure, not a field total-body-length definition.
- H = `dot(T01,y)-g`. N06 is the documented occipital proxy; head-axis unit vector h = `(N01-N06)/norm(N01-N06)`. K = `dot(N01-N06,h)`, the straight nose-to-proxy span; reject undefined axes. Do not use the bone tail as the nose tip. Record head pose; skull osteological length is a different measurement.
- Cheek width = absolute projection of N05_L − N05_R on x. Eye-to-nose projection = `dot(N01-(N03_L+N03_R)/2,h)`. Neck longitudinal span = `dot(N06-T01,z)`; it must be reported with sign and posture. Ventral chest clearance = `dot(T04,y)-g`. Ribcage width uses T05_L/R in a documented common transverse section. Do not select different z slices for each side.
- Forepaw breadth: transverse width across the five observed load-bearing toe surfaces, along the local paw transverse axis, not global x when paws turn. Hindpaw length: heel to longest toe along the local paw forward axis, excluding claw tips. Record both axes from actual pad/toe layout (method and landmarks) and both sides; no fur envelope or aggregate toe joint substitution. If the sole/toe extent cannot be identified, U.
- Joint segment lengths use 3D endpoint distances in one frame; optionally report orthographic side projections separately. Measure shoulder–elbow, elbow–carpus, carpus–each recorded distal endpoint and hip–stifle, stifle–hock, hock–each recorded distal endpoint; distinguish anatomical toe tips from aggregate skeletal endpoints. Do not compare lengths from different definitions or frames as though equivalent.

Compute the base standard's dimensionless ratios using same-revision L, H and K and unrounded values, reporting metres and dimensionless ratios separately. Check denominators positive and all contributing points present. Do not average left/right measurements to conceal asymmetry. Preserve raw readings and display a sensible precision based on the measurement method; do not imply submillimetre accuracy from manually selected vertices. The existing PB-01 bands remain **A** exploration guides, not CI acceptance limits or Frost measurements. A numerical outlier triggers an explanation and visual review; neither all-inside-band nor exact bilateral symmetry proves realistic anatomy.

## 4. Shared handoff record and comparability

Use Markdown or existing authorized evidence records; the following is a template, not a claim that data exists. PB-12 owns the actual independent case results. Do not create a competing acceptance schema or automated reference download.

| Field | Required content |
| --- | --- |
| Identity | Exact base, component and integrated commit(s), actual master/GLB SHA-256, source/rig/groom version, pose and load identity |
| Frame | A0/A1/R/B/G/W, unit and axes, ground, transform chain/provenance, rest versus neutral pose |
| Landmark | LM identifier, side/digit if needed, S/J/C, method (surface annotation / mapped joint proxy / measured contact), original model location or U |
| Measurement | Definition, endpoint IDs, raw value/units, uncertainty or sampling resolution, derived ratio if applicable; separate fur-off and fur-on |
| Reference | F or S ID; caption confidence and whether source is a biological claim, qualitative comparison or only candidate; no external pixels |
| Result | MEASURED / PROXY_ONLY / NOT_MEASURED, plus separate visual status PASS / NEEDS CHANGE / NOT ASSESSED per PB-01; link original evidence and PB-12 case |
| Routing | Owner, cross-owner dependency, discrepancy, suggested correction and retest scope |

Measurement status is not a visual verdict. A source bone map without an actual exported witness is PROXY_ONLY at best, not a measured final landmark. A surface value missing because of hidden geometry, invalid camera/pose, wrong variant or unavailable source is NOT_MEASURED. A missing required view is NOT ASSESSED. Do not use placeholders as zero values. Compare revisions only with identical landmark definitions and compatible frame, pose, fur state and camera. If an endpoint changes interpretation, start a new measurement series and retain the prior record. A changed mesh/rig or transform invalidates affected measurements; changed lighting can invalidate visual comparison without changing anatomy. Route shared seam/coordinate changes through PB-11 before assembly.

## 5. Supplemental scientific evidence and implications

See S12–S14 in the [catalogue](pb-01-reference-catalogue.md). These are species-level sources, not photographic dimensions or Frost-specific measurements.

- S12: comparative cranial/masticatory anatomy supports a relatively flat skull; retain readable jaw structure without an oversized rounded forehead or heavy brown-bear cheek. This does not prescribe a surface ratio or exact jaw hinge.
- S13: comparative paw-pad research distinguishes overall furry foot outline from contact-pad extent and microscopic roughness. Prefer an original fine-grained pad surface and interdigit fur; a broad paw is not a uniformly large naked pad. Snow friction experiments with model surfaces are not a physical coefficient for Arctic Leap or proof of traction on every surface. No gameplay or material implementation mandated.
- S14: controlled treadmill research examines gait kinematics and energetic cost in polar and grizzly bears. It supports plantigrade interpretation and motivates careful full-cycle weight-transfer assessment, not an adult-female launch velocity, animation speed, gait threshold or contact-force ratio. PB-07 owns authored motion and its evidence.

## 6. Review priorities for integration

| Priority | Risk identified in source/contract review | Owner / witness |
| --- | --- | --- |
| 1 | Applying adult length bands to pre-reach juvenile control positions, or scaling only mesh while retaining old skeleton | PB-02/06/11: actual G-frame landmark and scale table, all joints matched to body and paws; PB-12 S01/S02 |
| 2 | Head, throat and attachments aligned individually but incompatible after reach/export | PB-02/03/04/06/11: final mesh junction, eye/muzzle/jaw/ear original close-ups, pose checks; S02/S03 |
| 3 | Aggregate paw endpoints mistaken for toes or ground support | PB-05/06/07: plantar and dorsal originals, observed load support, contact evidence in actual surface frame; S04/M04 |
| 4 | Groom masks transferred without rest-space mapping or hiding incorrect base geometry | PB-08/09/11: exact mesh mapping and same-pose fur-off/on; S02/S05/M05 |
| 5 | Incompatible camera/lighting or changed runtime variant compared as anatomy improvement | PB-10/11/12: exact loaded asset and matched neutral review profile; S01–S06/R01/R02 |

These are integration risks, not confirmed defects in any shipped or development mesh. PB-01 proposes the coordinate vocabulary and evidence crosswalk for review. No new visual acceptance, exact Frost measurements, actual model geometry inspection, Blender build, runtime tests or independent agreement is claimed. Existing same-age frontal/paw/face reference gaps remain explicit. No photographic bytes acquired, copied or committed.
