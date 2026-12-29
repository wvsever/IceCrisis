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
