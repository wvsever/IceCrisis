# PB-11 — adult bear integration contract (proposed v1)

Baseline main: `0921502765c35076bc4a98b46bc9ed50f2953340`. Normative contracts remain [adult target](adult-polar-bear.md), [factory](factory-contract.md), [producer](producer.md), [owner exception](owner-approved-models.md) and [agent instructions](../AGENTS.md). This is an engineering interface proposal, not an authority receipt or artistic approval.

## Ownership and reconciliation

| Owner | Contribution | Interface |
|---|---|---|
| PB-01 | anatomical standard | named landmarks, reference confidence |
| PB-02 | torso, neck, shoulder, pelvis | neck/head and proximal limb seams |
| PB-03 | primary head | neck seam, eye sockets, ear roots, nose/jaw attachments |
| PB-04 | facial detail | sockets, attachment frames, local materials |
| PB-05 | limbs/paws | proximal seams, joints, sole/toe contact |
| PB-06 | rig and skinning | joint names, hierarchy, rest transforms, inverse binds, weights |
| PB-07 | movement | rig version, clip names, transitions, contacts |
| PB-08 | groom | rest mesh/UV identity, regional fields |
| PB-09 | rendering | groom encoding, runtime material mapping |
| PB-10 | lighting | review profile, no baked lighting in base colour |
| PB-11 | assembly and export | exact input closure and reproducibility |
| PB-12 | review | independent evidence and defects, not self-acceptance |

Observed open PRs at baseline: #497 (face), #498 (reference), #499 (owner-approved replacement), #501 (groom). #497 and #501 both change bear_coat.py: reconcile exact heads and semantic overlap before composing; no last-writer-wins. #499 changes shipped GLB, levels and register: do not touch these paths, do not assume merge or permission from title. Re-read main, PR heads, changed files and issues before each integration. #496 owns adult review, #64 editable lifecycle, #339 renderer. No exclusive engineering lease asserted.

## Interfaces

Canonical runtime remains polar-bear-cub; metres, right-handed Y-up, +Z forward, ground-centred origin. Blender source may use its native Z-up frame; document conversion and verify exported orientation, scale and handedness with actual landmark witnesses. No hidden unit compensation. Name anatomical left/right from the animal's perspective. Keep existing rig and material identifiers where possible. Record exact current names from a source inspection before freezing a version; do not invent baseline names.

Each component handoff must specify base commit, input hashes, author, license, owned objects/regions, changed files, interface version, dependencies and test evidence. For each boundary record ordered seam vertex correspondence (or explicit remap), rest position, normals, UV islands, weight mapping, attachment frame and tolerance agreed with adjacent owners. Landmarks include neck/skull junction, eye centres, ear roots, jaw hinge, scapula, elbow, wrist, hip, knee, hock, paw soles and toe tips. Record positions in rest-model metres and frame convention; PB-01 supplies anatomical targets, not guessed coordinates. Shared seams require both adjacent owners' review. Check manifold intent, normals, degenerate triangles, seam continuity and deformation in relevant poses; intentional openings and separate facial components must be documented. No indiscriminate weld or remesh.

Rig handoff includes hierarchy, rest matrices, bind matrices, skin weight normalization, joint limits and attachment names. Any changed rest geometry requires remapping and revalidation of weights, groom and animation; incompatible changes block composition until an explicit reviewed migration. Preserve ten required clips: idle, walk, run, crouch, launch, airborne, catch, land, swim, climb. Existing producer uses in-place 24 fps and named loop/transition contracts; validate endpoints and actual stance speeds, do not assume contact metadata exists.

Groom handoff pins rest mesh topology, vertex/UV correspondence and version. Existing TEXCOORD_1 and TEXCOORD_2 encode root-to-tip vector in rest model metres plus lock gathering; preserve this ABI unless PB-08/PB-09 agree a reviewed change. Do not silently drop extra UV sets during Blender export. Inventory exact material names and primitive assignments before editing; map body/face, eyes, nose, claws and pads semantically without renaming existing slots gratuitously. Preserve core PBR channel semantics, embedded PNG/JPEG and required tangents. Rendering-only changes do not authorize a new binary.

## Incremental assembly

1. Pin main and owner register; retrieve exact shipped GLB and matching editable source if available. Verify SHA-256 from bytes, not Git blob SHA or documented hash; inspect source objects, rig, material slots, packed textures, UV sets, mesh topology and animation inventory. Record retain/refine/replace decisions per component with evidence; source unavailable means unknown, not reusable.
2. Build an unmodified baseline in a trusted isolated Blender 4.5.14 environment using the existing producer. Keep outputs outside repository. Compare runtime bytes to registered hash; a difference is a finding, not grounds to update the register. A regenerated master is not the original master.
3. Integrate one compatible, reviewed contribution or a minimal coupled seam change at a time on an isolated integration branch. Pin every contributing commit and exact source hash. Preserve previous candidates; reject stale base, missing dependency, overlapping ownership or incompatible ABI until resolved. Never overwrite another agent's branch or canonical master.
4. Save actual editable uncompressed Blender master with bundled authored textures. Re-export in fresh Blender process with existing single-thread profile. Verify exact GLB byte equality against first export; .blend bytes are not guaranteed reproducible across rebuilds (producer documents memory-address variance). Hash actual retained master rather than claiming reproducible .blend bytes.
5. Apply existing candidate schema/revision() and validator, Khronos zero errors/warnings, exact transitive dependency closure, model bounds and clip inventory, skinning, embedded texture and tangent checks. Use producer QA/source verifier and exact-build PB-12 review; no duplicate replacement validator. Record source and GLB SHA-256, byte counts, tool versions, source commit, dependency revisions, structural report hashes, exact CI head and explicit missing evidence. Do not claim artistic or runtime acceptance from structural validation.
6. Rollback by selecting previous immutable input closure and revision; retain both artifacts and evidence. Never rewind shared refs or modify an approved runtime to roll back without owner authorization.

## Authority and limitations

Only PB-11 assembles the integration draft within this programme; this coordination convention is not an authenticated lock. Production stop #60/#70 prohibits candidate publication without trusted authority. Tooling/docs PRs can proceed independently; actual candidate outputs remain outside repository until authorized. Owner exception is exact-file specific. No new GLB, master, levels or approval register changes in this increment. No reference photographs downloaded, embedded or bundled; external links only per adult specification.

Baseline source bytes and full model inspection, exact hash recomputation, Blender execution, component integration, source re-export, structural checks and independent acceptance remain outstanding. PB-12 #496 reports baseline GLB inventory; that report is secondary evidence and not independent PB-11 verification.
