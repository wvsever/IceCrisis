# PB-08 — adult female regional groom, increment 1

Base inspected: 0921502765c35076bc4a98b46bc9ed50f2953340. Follow [adult art direction](adult-polar-bear.md), [producer contract](producer.md), [owner exception](owner-approved-models.md) and [VQ-14](../game/docs/vq14-polar-bear-coat.md).

## Baseline and change

The procedural producer generates the editable Blender scene and GLB; the coat is not a standalone sculpted hair system. The current source uses position/normal based hair lay, length, bare-feature masks, procedural skin textures and seeded curved locks. The game uses an instanced skinned shell with LOD-specific bases, a strand field and silhouette cards. VQ-14 already improved optical scattering, pale dry/wet coat and strand visibility; it reports a residual blotchy wet face. This increment leaves optical shaders and weather simulation unchanged.

The old author-space masks and exaggerated rear-leg fringe are inherited from the juvenile design. Refine the direction from shoulders into flanks and from neck down/back, reduce random wander, shorten limb fringe, reduce paw clumping, protect lips/eyes/nose/ear recesses, and bias existing silhouette-card roots using regional guard density. Keep belly variation and short facial fur; do not inflate the neck to hide an anatomy defect. No new photograph, master binary, runtime GLB or shader is committed.

## PB-02/03/04/05 mesh handoff

The groom is evaluated per sample, not bound to vertex indices, so a revised surface can be sampled again. The current soft masks use the existing producer's pre-reach rest space (X lateral, Y up, Z forward, metres, subtract SHIFT to obtain author coordinates). They are provisional for that geometry, not anatomical measurements of Frost or a true adult size. Revised geometry must provide an explicit mapping to this author space or replace the landmark masks jointly. Never apply the old masks blindly to a resized adult. PB-03/04 retain exposed facial boundaries, PB-05 retains pads/claws/toe separations, PB-02 supplies neck, chest, shoulder and pelvic landmarks. Rebind and validate on the revised mesh rather than sharing a mutable binary master.

## PB-09 / GPU-03 grooming interface

`bear_coat.grooming_fields(p, n)`, version `GROOM_FIELD_VERSION = 1`, accepts N×3 pre-reach rest positions and unit normals. Results are deterministic per point; values use authoring-space metres or dimensionless [0,1] relative artistic weights, not measured strand counts.

| Field | Shape | Meaning |
|---|---|---|
| tip_m | N×3 | Root-to-guard-tip vector; length and direction |
| guard_length_m | N | Norm of tip vector |
| underfur_length_m | N | Shorter insulating layer target |
| underfur_density | N | Relative dense undercoat coverage |
| guard_density | N | Relative guard-hair coverage; used to weight card roots |
| dry_clumping | N | Existing clumping control, reduced at paws |
| wet_clumping | N | Suggested wet clumping target, reduced change at muzzle |
| snow_retention | N | Upward-facing, hairy surface preference |

No additional GLB channels are assigned: existing TEXCOORD_1.xy + TEXCOORD_2.x remain the tip vector, TEXCOORD_2.y remains dry clumping. Underfur density/length, wet clumping and snow retention are author-side fields only, pending PB-09/GPU-03 agreement and actual renderer consumption. Existing wetness and snow state ownership stays with the runtime. No silent channel reinterpretation, material or LOD changes. Because the current producer applies reach() after grooming, check tip lengths/directions and card roots against the final exported rest geometry; revised anatomy must agree the coordinate transform before rebinding.

Regional intent: dense undercoat under longer but controlled shoulder/back and rump guards; shorter sleek head/muzzle, ear recess and compact paws; a moderate belly fringe, no trouser-like lower limbs. Underfur remains denser than guard hair. No physical strand-density calibration is asserted.

## Statistics and limits

Default producer lock budget is 3,450 cards, two segments each, four triangles per card (13,800 nominal card triangles). This is an analytical count from the build parameters, not an inspected GLB count or a GPU measurement. Existing shell layer/LOD and reflection policies are unchanged. Density weights redistribute the existing card budget; they do not increase it. Existing deterministic sampling is preserved; candidate scarcity or mesh mismatch must fail rather than silently invent roots. Measure actual root distribution, card triangles, shell layers, backend, frame time and GPU time on exact builds before acceptance.

## Reference and review protocol

Use the F01/F02 captioned 2013 Frost references and F03/F04 labelled gallery candidates from the adult art direction as visual comparison only. F03/F04 capture identity/year are unverified. No source pixels are downloaded, reproduced, embedded or stored; no unique individual markings are copied. The regional coefficients are artist-authored starting values, not quantitative measurements or verified findings from those photographs.

Before visual acceptance, run the producer tests and build exact-revision drafts outside the repository:

```sh
python3 games/arctic-leap/factory/test_producer.py
python3 games/arctic-leap/factory/produce.py --blender /verified/blender --out /output/pb08 --asset polar-bear-cub
```

Use the producer's validated Blender version and dependency setup. Record source and GLB hashes and run independent review. Capture matched neutral daylight side/front/three-quarter/rear and gameplay views, both full coat and truly fur-disabled (shells AND loose cards, with bare-skin presentation). The existing ?fur=0 only switches shell layers and is not sufficient. Capture face/ear, shoulder/neck, belly, elbow/hock, paw and toe detail, dry/wet/partially soaked and snow states, and LOD transitions. Inspect cards for exposed planes, floating roots, seams and silhouette instability. Compare only original renders, at identical pose, framing, resolution, exposure and renderer. Record known limitations and independent artistic review separately from tests.

**Evidence status:** this is a source increment. The editable binary, original and revised renders, final adult mesh rebind, dry/wet captures, and GPU timing have not been produced or inspected in this session. No artistic or runtime acceptance, new candidate publication or production authorization is claimed. Existing owner-approved model remains untouched.

## Increment 2 — anchored silhouette guard locks

Pinned main: `7adf3218eb663af4ff638bd399861247b8ea8e07`. PR #501 is merged; its exact-head [producer QA run 52564027953](https://github.com/wvsever/IceCrisis/actions/runs/52564027953) completed successfully, including both build shards, assembly, isolated source review and both scene review shards. That does not establish independent artistic approval. The PB-09 optics and PB-11 integration changes are also merged. PB-05/PB-06 follow-ups #523/#524 were open at inspection; avoid their shared anatomy, rig and test files.

### Defect and correction

The previous card centre starts 6% of hair length below its sampled root, but full-width rolled edges can extend above the local tangent plane. For example, the maximum width factor is .22 × 1.2 = .264 of length, and the permitted roll is ±1.1 radians. The higher root edge can therefore extend approximately 5.76% of hair length above that plane. This is a geometric risk of a visible root edge, not an observed rendered artifact.

The isolated `producer/bear_groom_cards.py` helper tapers root width to 55% of the previous width and increases local burial only where required to give both root edges a margin of at least 1.5% of the card length below the sampled tangent plane. The correction fades before mid-card. Upper-half positions and tip widths remain unchanged. Preserve existing sampling, seed, card and triangle counts, texture/UV contract, normals, skin weights and groom encoding. Do not increase the silhouette geometry budget or alter shaders.

The local-plane test does not prove that every edge is inside the real curved skin or that the transformed card remains well anchored under reach(), deformation, or LOD changes. Inspect real exported geometry and representative moving, wet and dry poses. The shared export-space reach and groom rebind remain a PB-11/PB-06 coordination item, not modified here.

### Reproduction and evidence

From `games/arctic-leap/factory/producer`:

```sh
python -m unittest -v test_pb08_groom_cards
```

Three NumPy-only tests passed locally: rolled-edge root margin including the old counterexample, unchanged upper-half positions and tip profile, and deterministic nondegenerate card triangles. The local implementation and test Git blob hashes match the committed files (`d17f1115d40f043322c99d5ff09404281e3da464`, `4410a75c8fd52ebfda307311effe115c178330ac`). The existing producer CI's `test_producer` suite additionally exercises the integrated `bear_coat.locks` path; the standalone new test command is not yet a mandatory CI step. No existing workflow is changed. Full exact-head producer/Blender review and actual groom imagery remain pending for this increment.

No candidate or development binary has been generated or published by this increment. Existing owner-approved bytes are unchanged. Link-only Frost reference policy remains in effect; no external image was copied.

## Increment 3 — export-rest groom alignment

Pinned main: `6b5badff991c224d97278ead717df6c0a2a8f800`. PR #530 is merged, and its exact-head [producer QA run 52594454377](https://github.com/wvsever/IceCrisis/actions/runs/52594454377) and the other 12 reported workflows concluded successfully. PB-06 #524 centralized the existing `reach` rest transform. PB-11 remains the integration owner; pending #545/#549/#550 develop isolated torso, shoulder and ear contributions. No edits to those contributions, PB-05's overlapping coat source, shader files, or lifecycle registers.

### Correct coordinate-space mismatch

Previously the producer transformed skin/card positions but left shell root-to-tip vectors and custom normals in pre-transform author space. In the transition from shoulder to head, the spatially varying map can change both hair length and direction. A uniform scale-only adjustment would not address the neck transition.

- The new `bear_groom_rest.export_tips(p, tip, reach)` maps both root and endpoint through the same shared map; their difference is the export-space root-to-tip vector. Bare skin remains zero. The existing `TEXCOORD_1.xy` and `TEXCOORD_2.x` encoding and dry-clump channel are unchanged.
- `export_normals` evaluates the local displacement Jacobian with centred differences and applies its inverse transpose, then normalizes. A non-finite, folded or singular map is rejected. Transport custom body and card shading normals consistently with the transformed positions.
- Retain the author-space normals, hair vectors and original sampling coordinates for texture baking, region masks, skinning inputs and guard-card selection. The surface unwrap/tangent validation uses the exported normals. The producer's existing authored normal-map relief, UV ABI, rig, animation, collision, card budget and runtime shaders are not redesigned.

No additional runtime operations or per-frame resource requirements are introduced; this processing happens during the producer build. No claim is made that the transformed card roots are inside the curved skin in every pose, or that a changed export is visually better until reviewed. Facial detail mesh normals outside the body and card meshes remain out of scope. Texture tangent-space relief in heavily transformed regions still needs visual review.

### Verification

From `games/arctic-leap/factory/producer`, run `python -m unittest -v test_pb08_groom_rest`. Four CPU-only regression tests passed locally (identity/translation, affine tangent orthogonality, nonlinear endpoint correspondence and bare-skin preservation, folded/singular rejection). These are mathematical fixtures rather than an inspected adult Blender master. The exact tested helper and test blobs are `c768f9eb9c0641b22896e2dabeea8322c341e9b1` and `66b2d7c044f43cfc748a6ebfb82ba2a143f5c00b`. The standalone test command is not yet a mandatory CI step; the existing producer workflow exercises the integrated build. No workflow modifications.

The integrated Blender build, exported UV/normal inspection and actual original/revised comparison are pending for this head. Re-run the exact-head producer QA and inspect the resulting export and regional close-ups under dry/wet lighting before PB-11 assembly. Preserve the owner-approved PRD model; no binary has been generated or published by this increment. No reference imagery copied.
