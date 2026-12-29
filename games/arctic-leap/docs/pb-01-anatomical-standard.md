# PB-01 — Adult female polar bear anatomical and artistic standard

Status: proposed for independent review, 2026-12-29. Governing owner direction: [adult polar bear](adult-polar-bear.md). Companion: [PB-01 reference catalogue](pb-01-reference-catalogue.md). Baseline main: `0921502765c35076bc4a98b46bc9ed50f2953340`. PB-01 owns documentation only. This standard does not authorize changing or publishing an asset, its identifiers, rig, collision, gameplay, or renderer.

## 1. Target and evidence hierarchy

An original, mature, healthy adult female *Ursus maritimus*, inspired by Frost (Misha/N23992) at about seven to eight years of age. Wildlife-documentary realism, with clear, appealing expression and believable athletic movement, not an individual likeness or a cub scaled up. Choose moderate healthy condition and a dry neutral coat for the common review baseline; seasonal, wet and action variations must preserve the underlying animal. Do not reproduce tags, scars, family poses or identifiable individual features. Frost is an artistic reference, not a measured specimen.

Evidence labels used below:
- **E**: published species-level information, with source ID; population, sex, method and season matter.
- **A**: proposed artistic/model-space working range or qualitative direction; not a published biological interval, hard acceptance threshold or measurement of Frost.
- **U**: unknown/unverified; requires real evidence before asserting. No landmark distances were extracted from external images. This revision verifies source text and captions, not the pixels of individual photographs; human browser-only comparative art review remains required.

[Catalogue](pb-01-reference-catalogue.md) gives source IDs. Scientific descriptions take precedence over a single misleading image. Caption-confirmed F01/F02 establish the preferred individual's age context, not calibrated dimensions.

## 2. Scale and proportion contract

The [exact registered bear anatomical baseline](pb-01-registered-baseline.md) documents the measured stored GLB envelope and rig proxies, and identifies the unresolved biological-reference-to-game scale mapping. It is not a measurement of neutral L/H or acceptance of the adult model. Do not silently resize the gameplay model to satisfy these artistic bands.

Published context: adult female length about 1.9–2.1 m (S03); S04 reports 1.8–2.1 m and female shoulder height up to 1.4 m. S01 reports female mass 150–350 kg with strong seasonal variation; S02 describes usual female mass about 150–290 kg, and adult shoulder height across sexes typically 1–1.5 m. These are different source populations and conventions, not joint distributions. S05 reports that modeled mature Svalbard males were about 1.16 times female length and 2.10 times female mass; S06 confirms sex-specific growth and strong dimorphism in head width and mass. Do not infer Frost's mass, shoulder height or exact skull measurements.

### Measurement convention (our original model only)

Use neutral quadrupedal stance on a flat ground plane, head forward in relaxed alert posture (not raised or curled), mouth shut, spine neutral, all four paws bearing weight, no step phase. Record model-space units in metres after import scale; do not rely on an arbitrary bounding box or gameplay capsule. Use the actual asset axes and report axis mapping; anatomical forward, dorsal/up and left/right are the semantic directions. Evaluate skeletal/base-mesh landmarks without groom, then report fur-on surface silhouette separately.

Define L = straight horizontal projected distance from nose tip to tail root (not stretched field length, not curved tape or tail tip); H = ground to dorsal withers surface in the fur-off neutral pose; K = nose tip to rear occipital landmark, projected along the head's own axis. The zoological length convention is not assumed to be identical to L. The following are broad initial **A** exploration bands for the original sculpt, deliberately not confidence intervals. Use them to detect gross outliers; calibrate against multiple external views and the actual mesh before freezing an asset. Do not resize a published asset or collision envelope to enforce them.

| Quantity | Initial working envelope (A) | Measurement and rationale |
| --- | --- | --- |
| Neutral projected L | 1.8–2.1 m; sketch nominal 2.0 m | Approximate species context S03/S04; pose convention differs |
| H | 1.0–1.3 m; sketch nominal 1.15 m | Conservative project exploration inside adult context, not an observed female range |
| H/L | 0.50–0.65 | Evaluate together with L and posture; reject contradictory combinations |
| K/L | 0.15–0.22 | Small elongated head rather than juvenile round skull |
| Maximum cheek width / K | 0.45–0.65 | Fur-off across cheek region, not ear span; avoid wide male or narrow dog-like face |
| Nose-to-inner-eye longitudinal distance / K | 0.35–0.55 | Face-axis projection; eye landmark bilateral mean, not skull rostral measurement |
| Occiput-to-withers longitudinal span / L | 0.15–0.25 | Neutral pose only; long neck must blend smoothly into chest |
| Ground-to-ventral chest / H | 0.38–0.55 | At sternum behind forelimbs; preserve torso depth and leg clearance |
| Maximum ribcage width / H | 0.32–0.50 | Transverse base mesh excluding forelimbs; fat and season alter outline |
| Forepaw breadth / L | 0.09–0.14 | Across load-bearing toes in neutral stance; S02 reports paws up to 30 cm across in species, not typical female size |
| Hindpaw length / L | 0.12–0.17 | Heel to longest toe, excluding claw; compare actual contact footprint, not fur length |

Bands are author-proposed blockout starting points, not individually sourced morphometrics. No fabricated precision: if credible reference comparisons disagree, document measurement definitions, pose, scale and reasons and revise the proposed band through PB-01 review. A visually convincing outlier is reviewable; a model inside every range is not automatically acceptable. Do not calculate dynamics, mass distribution or automatic CI pass/fail from these bands. Exact internal skeletal proportions, regional fur lengths and segment ratios remain U until supported by appropriate evidence.

## 3. Shared landmarks

Landmark identifiers below are semantic review annotations, not required Blender bone names, exported node names or runtime APIs. PB-02 onward may map them to existing actual geometry and rig. Distinguish skeletal/joint centres (J), external fur-off surface (S) and contact (C). Suffix _L/_R for bilateral points; use paired centres for widths. If hidden or not inferable, mark U rather than guessing; fur-off landmarks can differ from fur silhouette.

| ID | Type | Anatomical definition / purpose |
| --- | --- | --- |
| N01 | S | Nose tip, midline; length and face profile |
| N02 | S | Nasal bridge transition between nasal pad and forehead |
| N03_L/R | S | Inner eye corner; muzzle projection, eyelid alignment |
| N04_L/R | S | Outer eye corner; eye aperture and orbital relationship |
| N05_L/R | S | Maximum cheek/zygomatic region surface |
| N06 | J | Occipital base of skull; head/neck pivot proxy, not ear position |
| N07_L/R | S | Ear insertion on skull; compare compact ear placement |
| N08 | S | Chin/jaw underside at closed mouth |
| N09 | S | Throat-to-ventral-neck transition |
| T01 | S | Withers, dorsal shoulder surface in neutral stance |
| T02_L/R | J | Glenohumeral joint centres, beneath scapular muscle |
| T03_L/R | S | Outer scapular/shoulder contour; not joint centre |
| T04 | S | Ventral sternum/chest immediately caudal to forelimbs |
| T05_L/R | S | Widest ribcage point in common transverse plane |
| T06 | S | Dorsal lumbar transition behind ribs |
| T07 | S | Ventral abdominal contour behind ribcage |
| T08_L/R | J | Hip articulation centres beneath pelvis |
| T09_L/R | S | Outer rump/hip volume |
| T10 | S | Tail root at sacral/rump transition |
| F01_L/R | J | Elbow; upper arm–forearm junction |
| F02_L/R | J | Carpus/wrist; forearm–forepaw articulation |
| H01_L/R | J | Stifle; femur–tibia junction, not visible backward-pointing hock |
| H02_L/R | J | Hock/tarsus; lower-leg–hindfoot articulation |
| P01_L/R | C | Forepaw support patch centre (neutral contact) |
| P02_L/R | C | Hindpaw support patch centre |
| P03 | S | Five distal toe tips per paw, numbered medial to lateral |
| P04 | S | Heel/palmar or plantar pad boundary per paw |
| P05 | S | Claw root and tip for each digit; non-retractile appearance |

Prefix these landmark IDs with LM- in review records (e.g. LM-F01_L) to distinguish them from catalogue F01. Publish text mapping and own-render annotation only. Compare projected joint-to-joint lengths and their ratios (shoulder–elbow, elbow–carpus, carpus–toe; hip–stifle, stifle–hock, hock–toe) on each side; record true 3D lengths separately. No forced fore/hind equality, segment ratios or bone relocation without inspection. The joints must remain coherent under flexion, extension and contact. Distinguish thigh/upper arm buried in body volume from externally visible lower limbs.

## 4. Regional anatomical acceptance direction (A unless marked E)

| Region | Aim | Reject or investigate |
| --- | --- | --- |
| Skull and face | Long, relatively small narrow head (E S01/S07); restrained forehead-to-nose slope; broad enough nasal pad, visible nostrils, subtle jaw/lip split, deep-set small eyes, curved lids and compact furred ears | Spherical cub head, exaggerated cheek bulges, pointed fox/dog muzzle, human eyebrows/smile, giant eyes, rabbit ears, flat featureless face |
| Neck | Distinct elongated head-to-shoulder bridge; gradual dorsal and ventral transitions, throat readable on side and 3/4; retain enough mass for a large carnivore | Abrupt tube, featureless head merged into trunk, mane, dominant male neck barrel or unnaturally pinched throat |
| Shoulder/chest | Paired scapular volume over thorax, strong upper forelimbs blending into chest, rounded deep ribcage; shoulder movement can alter dorsal contour | Grizzly-like persistent hump (E S07), rectangular torso, rigid cylindrical shoulder or huge male chest |
| Abdomen/pelvis | Smooth rib-to-waist-to-rump transitions, healthy padding and rounded strong hindquarter; rump not a separate sphere; tiny tail (E S02/S04) | Exposed bony pelvis/spine, wasp waist, gross distension, exaggerated muscular striations or long tail |
| Forelimbs | Upper arm integrates into chest, elbow and wrist define subtle bends, broad forepaw supports load; forepaws paddle in swimming (E S02) | Straight pipes, detached shoulder, inverted joint, digitigrade default or flipper-like paw |
| Hindlimbs | Thigh integrates with pelvis, stifle forward of hock in normal flexed standing geometry; purposeful hock and heel contour, elongated plantigrade hindfoot | Human knees, reversed stifle, rabbit-like crouch at rest, hooves or identical mirrored forepaw geometry |
| Paws | Five toes and strong curved claws (E S04); broad furred paw, pad texture and interdigit fur (E S02), distinct fore/hind outlines; paw flattens under load without liquefying | Slipper/single mitten shape, human fingers, giant talons, uniformly bald black sole, hovering/interpenetration or permanently splayed toes |

Front: small head relative to body; paired ears and eyes anatomically seated, tapered neck broadening into chest, credible bilateral support. Side: readable cranial profile, long neck, shoulder/thorax and belly/rump transitions, distinguish fore and hind articulation and short tail. Rear: pelvic mass and hindfoot spacing, hock-to-heel chain, no narrow dog-like haunch. Elevated and three-quarter: continuous volumes, chest-to-pelvis width transition, muzzle depth and jaw, no geometry that works only from one side. Underside/paw close-up: pads and five claws, fur around rather than obliterating all contact cues.

Weight distribution: quadrupedal plantigrade support and stance-dependent loading; wide contact patches, coherent center of mass over support polygon at quiet rest, with support changing naturally through gait. The forequarters carry substantial mass but exact fore/hind force percentages are U; no fixed numeric split or derived gameplay mass. Observe planted contact, pad deformation, wrist/hock flexion, shoulder/scapula excursion and release order, not merely the root transform. During jump/landing, airborne phases need no support polygon; contacts must agree with motion and existing gameplay collision. PB rig/animation owners validate, PB-01 does not change physics.

## 5. Adult female versus juvenile and adult male

| Dimension | Juvenile tendency (qualitative) | Target adult female | Adult male tendency |
| --- | --- | --- | --- |
| Head and eyes | Rounder apparent cranium, shorter face, relatively prominent eyes and ears | Elongated face, modest eyes/ears, compact head relative to mature body | Larger absolute skull, stronger cheek width (S06) |
| Neck / chest | Shorter-looking connection, immature volumes | Long, muscular but not massive neck; substantial torso | More massive neck, may exceed head width visually (S01) |
| Torso / legs | Smaller absolute stature, proportions still developing | Deep adult chest, developed pelvis and limb volumes, no puppy stance | Greater absolute length and especially mass (S05/S06) |
| Coat | Fluffy appearance may obscure juvenile anatomy | Regionally varied dense coat, controlled contour | Male foreleg guard-hair dimorphism documented (S06); do not import exaggerated male fringe |

These are tendencies, not a means to sex or age an uncaptioned photograph. Individual, body condition, posture and seasonal pelage can obscure differences. Keep an adult female target without anthropomorphic sexual markers. Mature athletic does not mean lean like a wolf.

## 6. Healthy condition, fur and appearance

Body condition is not age, structural size or musculature. S08 describes a five-category field fatness index validated against other condition measures in immobilized bears; it is not a clinical score that can be assigned from a single photo or mesh. Choose a moderate, healthy-looking condition as a visual direction, with smoothly padded ribs and rump, no visible vertebral or iliac ridges, no extreme sag or bloating. Avoid claiming a Frost-specific condition score, precise fat layer or weight. Lactation, fasting and fat gain may alter the same animal over months; never average those outlines as if skeletal landmarks moved.

E: dense insulating undercoat and outer guard hairs, colour varying with lighting, fur condition and season (S01/S02/S04/S07). A: region-specific grooming guidance, relative lengths rather than centimetre targets:
- Nasal pad, lip margin and visible skin at eyelids: controlled sparse-to-no hair only where anatomically appropriate; eyes and nostrils remain unobscured. Muzzle/face short and directed with surface flow; slightly fuller cheeks and ear rims.
- Crown and neck: short-to-medium blending into denser lateral and ventral neck, without a mane or uniform long strands. Shoulder/back flow follows body toward rump, with subtle changes around scapula.
- Flank/abdomen and rump: denser and generally longer-looking guard coat, restrained irregular tuft edges; visible volume remains anatomical rather than a shaggy curtain.
- Limb fronts: shorter directional coverage; posterior limb transitions fuller but controlled. Paws: short outer coverage with tufts around toes/pads; no hanging wool that erases toe geometry. Avoid exaggerated male foreleg fringe.
- Dry coat: off-white/ivory range, neutral bright highlights and soft occlusion; preserve dark nose and claws without baking blue snow bounce, golden lighting or gray facial shadow into albedo. Wet coat: clumped, flatter, slightly darker-looking due to changed scattering, not altered skeleton or permanent dirt. Snow, water and seasonal condition are overlays, not a substitute for grooming or anatomy.

Compare fur-disabled and fur-enabled renders. If only fur-on looks plausible, correct base anatomy first. If only fur-off looks plausible, correct groom volume/flow rather than changing skeletal proportions. Do not prescribe shader implementation or simulation.

## 7. Photographic perspective and review procedure

Use the catalogue as browser-only reference. Perspective and pose alter apparent length: a near muzzle or paw can look huge; foreshortening can hide the neck; looking down compresses leg height, looking up hides back and pelvis; crouching or a step phase changes apparent withers and belly. Long-lens distant views reduce perspective distortion but may hide features; cropping does not change perspective. Backlight exaggerates fur edges, snow bounce alters apparent colour, wet or windblown fur changes apparent mass. Do not infer age, sex, capture year, focal length, distance, mass, precise lengths or calibrated 3D geometry from file name or single image. A collar, edit or mixed documentary footage can further mislead. Treat ambiguous views as qualitative only.

Required original-model review set (no external image attachment, side-by-side collage, overlay, capture or frame extraction):
1. Pin exact asset/master hash, game build/commit if applicable, rig/rest pose, units, camera, projection, lighting and fur state. Existing approved baseline is `polar-bear-cub.glb` in [owner-approved models](owner-approved-models.md); ID/name remains unchanged and exact geometry is not inspected by PB-01.
2. Render orthographic neutral front, both sides, rear, top or elevated three-quarter and front/rear three-quarter (fur-off and fur-on, same framing and ground). Record camera axes and scale. Neutral diffuse light with readable shadow/fill; no dramatic effects that conceal anatomy.
3. Render model-only face profile/front/three-quarter, fore/hind paws top/side/sole, shoulder/chest and hindquarter. Record landmark coordinates or U and measurements for both sides. For visual art review, open linked F01/F02 in a browser separately; use supplementary references for missing views and note identity/date confidence and perspective limitations.
4. Record original perspective gameplay views and movement captures (walk, crouch, launch, catch, landing, swim/climb if supported), contact and coat states; distinguish stylized gameplay from neutral biological comparison. Use actual backend and measured performance only when available. PB-01 does not supply these renders or change code.
5. For each region and view report PASS / NEEDS CHANGE / NOT ASSESSED with reference ID(s), observation, uncertainty, model revision, suggested correction and owner. PASS requires coherent multi-view evidence, not just numerical bands. Missing required views or landmarks are NOT ASSESSED, never automatic PASS.

Example evidence record (text template, not an actual finding): `revision=<hash>; view=left orthographic dry; region=neck; landmarks=LM-N06,LM-T01; ref=F01 (dated),S01 (species); observation=<own model finding>; status=NOT ASSESSED; confidence=<reason>; owner=<assigned workstream>`. Store only original model renders and textual observations under authorized review paths, not third-party image copies. No resemblance metric, photo reconstruction, runtime/CI requests, or source-pixel scoring.

## 8. Handoff and verification

The [registered bear static anatomical observations](pb-01-static-anatomy-review.md) record advisory findings from verified original-model renders. Use them as revision-bound review priorities, not as evidence of integrated DEV geometry or independent acceptance.

Use the [PB-01 landmark handoff and measurement protocol](pb-01-landmark-handoff.md) to reconcile the author, post-reach, Blender, exported rest and posed coordinate spaces with PB-06, PB-11 and PB-12. Its crosswalk is a proposed review interface, not a new rig ABI. The adult exploration bands apply only to the evaluated neutral model; do not compare untransformed producer constants against them.

All PB-02 through PB-12 consume this same vocabulary and evidence labels; each agent must read the governing plan and catalogue, pin main and its own exact asset/build, reconcile active work, and register proposed deviations before relying on changed landmarks. This is a shared interface, not assignment of new ownership or an authenticated claim. Scope by existing assigned task: body/face/paw owners use the same landmarks and scale; rig and locomotion owners map joints, support and pose; groom/material owners preserve fur-off silhouette; rendering/integration and QA owners use neutral matched original renders and the review rubric. No agent should independently redefine adulthood, body condition or photograph identity. Route proposed anatomical changes to PB-01; production publication and independent acceptance remain governed separately.

PB-01 acceptance: independently review biological references, caption confidence, landmark definitions, artistic range caveats, all-view criteria, reference handling and scope. No exact Frost measurement, visual comparison to current mesh, rig validation, runtime validation or independent artistic approval is claimed here. Remaining gaps: verified same-age frontal/three-quarter and paw/face close-ups, field-calibrated detailed segment measurements, direct browser-only visual review and exact model evidence by assigned agents. These are not blockers to adopting this proposed shared vocabulary, but prevent claiming completed visual acceptance.
