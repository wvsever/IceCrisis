# PB-01 — Adult torso-v2 and head-v3 anatomical reassessment

Follow-up to [regional DEV reassessment](pb-01-regional-dev-reassessment.md) (#605), 30 December 2026. Pinned main `88ccc9da05ba813a6305badb101c68fbf7a5a6fc`. This is PB-01's advisory anatomical review of actual original-project component evidence. It does not modify models, approve a component, replace PB-11 compatibility verification, or provide PB-12 independent artistic acceptance. The registered GLB digest remains `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a` at this main revision; none of the reviewed artifacts is that registered model or a composed adult DEV master.

## 1. Verified evidence

Retrieved the following four completed GitHub Actions archives; independently computed their SHA-256 values and matched artifact metadata, checked the exact inventories, recomputed all listed payload hashes, and verified every PNG with its decoded dimensions. Reviewed all 28 images in matched original-model-only contact sheets. No external reference photographs retrieved, no image files committed. No Blender master was opened locally.

| Artifact / capture | Archive SHA-256 | Report SHA-256 |
| --- | --- | --- |
| Torso baseline, 18185714490 | `16a36c34056b6cbf7638ae476f3b47da58d80e8427418d4c8a009a87a2d344be` | `9ad9cde2cd3bb1ab6277158797995c744a15df6386ac38f5b26f0d469f33ddae` |
| Torso-v2, 18186707914 | `74e5514a04c46a7089f15815ce4d87036b66cc6f1d6d42275a09c4a6ac765fb5` | `7c13630ccd61a2b4ccd440ac0a9bb4dd870939a5c4e3f0331ba1f1fa804d6c13` |
| Head-v3 visual evidence, 18190880963 | `c8d852d55b45f7a479d1d17a844cb8d5964f86ce88491856c2851386ac5f05c7` | `d3aae630c477228b8667ba58b23dc8df92ee40f45bb20cb397a7e8d779683b84` |
| Head-v3 editable component, 18189094298 | `fe7a96a8144e6f83ff96f54f193fa71707a2ec4e63ec781bd3a77a676acaafac` | `929d5b9bbd191281888d171ff09c2b08fe25bdd8488bfdf3807f54c0882a6002` |

- Torso pair: [run 52620850132](https://github.com/wvsever/IceCrisis/actions/runs/52620850132), merged #596, exact head `c267ee766b7829070c3153a5c44a3d6f71c54cf2`. Each archive contains eight 1100×900 clay/coat views and the regenerated master and GLB; all ten payload hashes per archive verified. Baseline GLB SHA-256 `3965605f237dee193c81d7c97c00c0f680faad58cabdc415c6795e373cb4b9a0`; v2 GLB SHA-256 `494d7febe0fdae553786cfd2c70216f1b066019a88b0145322b7e8372ff942bd`. Both reports state Blender 4.5.14 LTS, 42,865 vertices, 55,504 triangles, 37 bones, dimensions 0.4203 × 0.7823 × 1.0971 m. These are reported facts; equal totals do not establish topology correspondence. PB-02's open #619 separately measures actual exported sections and reports differing body vertex counts.
- Head pair: [run 52627071606](https://github.com/wvsever/IceCrisis/actions/runs/52627071606), merged #601, final exact head `2691f8db1ee1a6c8250a0d5b54b619feae84017a`. Twelve 1600² CPU Cycles clay/wire images (three views per variant and mode), all listed byte lengths and hashes verified. The component `pb03-head-v3.blend` is 14,012,377 bytes, independently computed SHA-256 `523e8a7a9b9422e81e505f061dce0742f9d6d769205fe49bd569263cde0d0fcb`. Report and component agree on mesh audit. It is an unrigged regenerated envelope, not an actual registered master, finished face, or integrated rigged character.

Do not compare absolute silhouette or pixels across these two independently generated profiles or reuse the prior V1/V2 images from other heads as a common baseline. Within each pair, the original same-run baseline supports qualitative comparison. No 3D surface landmarks, gameplay scale, deformation, lighting or Frost comparison were measured here.

## 2. Torso-v2: retain promising anatomical direction

| Earlier concern | Matched evidence | Advisory finding / remaining work |
| --- | --- | --- |
| PB01-V03 high rounded croup | side-clay, three-quarter-clay | Croup is visibly lower and the upper back-to-rump transition is less abrupt than its own baseline. Retain the rounded pelvic mass; do not flatten further without inspecting side/rear and loaded stance. |
| PB01-V03 compact rib cage | side-clay, three-quarter-clay | Thorax-to-loin contour reads fuller and more continuous; the ventral profile remains a compact body with a distinct chest-to-abdomen break. Improvement is modest, not a fully adult proportion verdict. |
| PB01-V01 shoulder/neck | front-clay, side-clay | Neck remains elongated; the shoulder root and upper forelimbs are still diffuse. Do not solve this by exaggerating a hump or broad male neck. Coordinate PB-06 weight changes with actual integrated shape. |
| PB01-V03 rear silhouette | rear-clay, rear-coat | Broad pelvic volume and bilateral hindlimb contours remain recognizable; front/rear differences are subtle at the review framing. No conclusion about topology or stance forces. |
| PB01-V06 fur masking | matched side/three-quarter coat versus clay | Coat reduces readability of the small contour changes. The smoother underlying topline is worth preserving, but current component coat renders cannot certify actual WebGPU optics or the final groom. |

Recommendation: **retain torso-v2 as a candidate component for PB-11 compatibility and assembly review**, not an accepted adult body. Preserve the v2 contour direction using the actual exported section witnesses developed by PB-02 #619; this review does not duplicate that numerical tool or independently certify its measurements. At integration record actual LM-T01/T03/T04/T05/T06/T07/T09, relative chest/pelvis widths and pose, including any landmark mapping from source to final G frame. Check continuity into head and proximal limbs, topology/remeshing effects, skin weights, groom rebinding and locomotion. The unchanged reported full extents do not resolve biological-versus-game scale or establish L/H.

## 3. Head-v3: do not integrate as-is

| Earlier concern | Matched evidence | Advisory finding / required correction |
| --- | --- | --- |
| PB01-V02 rounded head and broad cheeks | front-clay, three-quarter-clay | V3 changes cheek contour and muzzle-jowl separation, but the front develops distinct ring-like raised/recessed orbital boundaries and localized muzzle-side pads. The head still has a broad lower cheek silhouette. Prefer continuous cheek/orbit volume, not mask-like relief. |
| PB01-V02 forehead and nasal bridge | side-clay, three-quarter-clay | Crown and bridge show localized bumps/steps absent or less apparent in the matched baseline. The elongated muzzle remains; preserve its length while smoothing the profile. Avoid a grizzly-like forehead break. |
| PB01-V01/V02 jaw and throat | side-clay, three-quarter-clay, side-wire | Pronounced notch at the rear lip/mouth corner and adjoining underjaw fold interrupt surface flow. Do not merely add fur or lighting to obscure them. Review full lips/lining, jaw attachment and mouth closure after correcting the envelope. |
| PB01-V07 orbital/ear attachments | front-wire and three-quarter-wire | Existing sampling connectivity is present in the rendered wire; local changes concentrate around protected features. Actual socket/eyelid/ear attachment fit and deformation cannot be inferred from this unrigged envelope. |

The mesh audit reports **87.5% applied sculpt strength**, after rejecting full strength for one reversed triangle (reported, not independently recomputed). At that selected fraction it reports zero newly collapsed/reversed triangles across 289,640 audited triangles, maximum actual displacement 0.017165 m versus requested 0.019617 m, edge-length ratio 0.583108–2.105962 and area ratio 0.454985–1.882304. These are geometric diagnostics of the isolated envelope, not anatomy targets, evidence of all-surface intersection freedom, or verification of actual rigged/decimated/exported mesh. Passing the bounded audit does not override the visible orbital rings, notch and discontinuous crown.

Recommendation: **hold head-v3 from direct integration; evaluate the corrected successor instead**. PB-03's open #627 independently identifies the same artifacts and proposes head-v4 with wider mask transitions, reduced amplitudes and a rigged regeneration path. Do not assume v4 resolves them before actual images and asset outputs are available. Review the contour at comparable scale in front, side and both three-quarter views, clay and original material; verify continuity through the protected orbital/nasal/mouth/neck neighborhoods. Inspect actual evaluated jaw/eyelid motion and attachment fit with PB-04/06. The raw envelope indices are not canonical producer or integrated master indices. PB-11 should reconcile the successor with torso-v2, not paste the unrigged v3 shape key into a different mesh.

## 4. Cross-component integration recommendation

| Concern / owner | Recommendation at inspected main |
| --- | --- |
| PB-02 / PB-06 / PB-11 | Use torso-v2 direction for compatibility review; verify actual rib cage and croup witnesses (#619) and posed shoulder/limb continuity. |
| PB-03 / PB-04 / PB-11 | Keep v3 as historical evidence, not preferred assembled head. Compare v4 (#627) and actual facial attachments, including prior underjaw dark marks (PB01-R02), whose cause remains unknown. |
| PB-05 / PB-06 / PB-07 | #600 and #602 merged source experiments; #625 and #626 propose claw-root and pose correction work. Verify combined digit/load ownership; do not double-apply toe splay or confuse bind and loaded stance. |
| PB-08 / PB-09 / PB-10 | Rebind groom on the selected actual torso/head/limb rest geometry. Assess original static coat separately from native game coat; no shader conclusion from the reviewed component images. |
| PB-11 / PB-12 | #584 compatibility gate merged; use actual component and master identity, not its existence as proof of integration. No integrated adult source/runtime pair or TST nomination was verified. Independent same-revision anatomy, wire/rig, non-occluded paw, motion and runtime evidence remains necessary. |

Review statuses here describe the observed direction of individual experiments, not promotion authorization or an independent case verdict. Keep #496 open. The integrated adult DEV model should receive the next substantive PB-01 assessment; measure real surface landmarks against the [shared protocol](pb-01-landmark-handoff.md) and resolve the biological reference/game scale distinction rather than deriving measurements from these screenshots. Actual Frost comparative review remains outstanding. No external photographs, no changes to scientific bands, production authority, runtime code or assets.
