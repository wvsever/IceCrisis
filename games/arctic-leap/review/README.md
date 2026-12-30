# PB-12 review-only static evidence

Refs #496, #265 and [PB-12 protocol](../docs/pb-12-photorealism-verification.md). This review runner is separate from the Factory production-candidate pipeline and browser gameplay verification. It reads only the owner-registered shipped bear at the exact checked-out Git head. It does not modify asset files, open editable masters, publish artwork or issue acceptance receipts.

## Run

The dedicated **Arctic Leap PB-12 static evidence** workflow runs only on its own code/workflow PRs, or by manual dispatch on a selected revision after integration. It uses the existing checksum-pinned Blender archive cache and free CPU runner. No changes to existing required checks or other workflows. Repeat by dispatch after owner-approved bear replacement; no automatic expensive render on every unrelated PR.

Locally, with Blender 4.5.14 installed:
```sh
HEAD=$(git rev-parse HEAD)
python3 -m unittest discover -s games/arctic-leap/review -p test_pb12_static.py -v
python3 games/arctic-leap/review/pb12_static.py --head "$HEAD" --preflight
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --threads 4 \
  --python games/arctic-leap/review/pb12_static.py -- --head "$HEAD" --out /tmp/pb12-static-new
```

The output must be a new directory outside the repository. The fixed profile renders six orthographic directions at 768² in each of fur-on, fur-off and clay modes. Fur geometry is hidden, not just its shader. Camera, neutral lighting, bind pose, resolution and render settings are fixed across all views. The profile uses the current bear's verified eye-end axis and explicit material partitions; unknown partitions or geometry outside the framing require a reviewed new profile, never silent refitting. The manifest binds each original PNG to its SHA-256, exact Git head, actual GLB hash and Git blob, camera and lighting. Retain the artifact with its exact workflow run and independently hash the manifest; inspect the original images before recording visual findings. No image resemblance metric or photo references are fetched.

## Baseline reconciliation

Main inspected at `7adf3218eb663af4ff638bd399861247b8ea8e07`; the registered bear changed since PR #500. Registry declares SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a` and Factory revision `9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad`. Connector-observed actual GLB blob `0cc7e963e7c670d392e41229bcacd0c257c468cc`, header length 6,094,416 bytes; facial material accessor positions support +Z glTF (Blender -Y) muzzle end. The runner independently recomputes both hashes before rendering; previous visual hypotheses remain unconfirmed. This increment supports static S01 and partial S02 only: bind pose, no floor, no topology/skeleton overlay, no facial/paw detail crops, wetness, animation, actual gameplay or physical GPU evidence. It is not a replacement for existing Factory structural/visual QA. Successful capture is CAPTURED_NOT_REVIEWED, not OBSERVED_PASS or acceptance. Keep #496 open.


## Regional diagnostic increment — S03 and partial S04

PR #529 is merged. Its exact-head [capture run 52594259012](https://github.com/wvsever/IceCrisis/actions/runs/52594259012) succeeded and published artifact `pb12-static-5346ac183878974938bbce64949639e31969105a` (ID 18175599326). This confirms workflow execution and artifact availability, not image review or acceptance. The registered GLB digest was unchanged at main `db108c3a0be466ad20b4a8c12744cb289f6a840a`.

The same workflow now captures 18 additional 640² original PNGs, preserving the existing 18 full-body 768² views:

- Head: front, side and three-quarter, with and without fur geometry (six views).
- Four individual paw regions: outer side, dorsal and underside (twelve views), intact fur-on model.

The separately named fixed detail profile records camera matrices, region centres, scale, resolution, landmark count and PNG hashes. Eye/mouth material vertices and head/ear bones witness the head framing. All four paw regions must contain actual claw material vertices; the inspected registered GLB has 210 position-accessor entries per quadrant, which is not a toe or claw count. Paw labels use Blender world-coordinate signs, not assumed anatomical handedness. Incompatible, missing or nonfinite landmarks fail closed; there is no silent recentering. The camera frustum witnesses do not establish actual surface visibility, pad detail, toe number, correct anatomy, or contact with a floe. The intact model may occlude structures, especially in dorsal views. No floors, weight-bearing pose, wetness, animation or runtime rendering are covered. S03 is capture-only; S04 remains partial. Compare only compatible capture profiles and inspect original images before creating confirmed defect reports.

The earlier baseline subsection describes the historical scope of PR #529. The new exact-head unit tests and captures must be verified before reporting the regional increment as operational. No new required workflow or unrelated-PR trigger was added. Keep #496 open.


## Imported topology and bind-rig evidence — S02

PR #554 merged; [exact-head run 52610464598](https://github.com/wvsever/IceCrisis/actions/runs/52610464598) succeeded and published artifact ID 18183251274 (14,980,714 bytes). This is capture evidence, not visual inspection. Main inspected at `dda234184de01e7590cde83c5d629947e6a46ffb`; the registered bear digest is unchanged.

This increment preserves the 36 existing PNGs and adds six fur-disabled imported triangle-edge renders at the full-body camera settings, plus six standalone projected bind-rig SVG diagrams. The diagrams use the same camera matrices as their paired clay views, identify each bone with an SVG title, and record world-space head/tail, parent, length and deform flag in the manifest. Bone tails reflect Blender's imported display convention, not authoritative anatomical landmarks. Diagrams are x-ray projections, not rendered occlusion, skin weights or deformation evidence. No model or rig is edited.

Indexed mesh reports for body and details record vertex/edge/polygon/triangle counts, loose/boundary/two-face/multi-face edges and exact zero local polygon areas. UV and normal seams remain split; a boundary is not proof of a hole and a two-face edge count is not manifold certification. Unknown or invalid topology and exceeded budgets fail closed. No geometric welding, self-intersection, source quad topology, animation or weight-quality claims are made. The additional profile is independent of the existing matched camera profiles. All 48 files (42 PNGs and six SVGs) must be present in the exact-head manifest. New tests cover incidence, malformed edges and bounded SVG projection. Actual new execution and review remain pending; issue #496 stays open.


## Offline locomotion evidence — partial M01 and M04

PR #579 merged; [exact-head static run 52624123020](https://github.com/wvsever/IceCrisis/actions/runs/52624123020) succeeded and published artifact 18187698604 (18,067,070 bytes). Main inspected at `32165d28ee1ab71d8d46df41107dc49b5218551a`; the registered bear GLB blob remains `0cc7e963e7c670d392e41229bcacd0c257c468cc`.

The new runner reuses Factory imported animation activation, evaluated body geometry, authored contact diagnostics and APNG generation, without changing the existing static profile. It samples walk and run at approximately 24 Hz, including exact clip endpoints, and captures eight side-view frames per clip plus sampled APNG previews. The source GLB declares walk 26/24 seconds and run 13/24 seconds. Sixteen named joint-head trajectories and maximum evaluated body vertex step, excursion and loop endpoint displacement are measured; no motion thresholds imply realism. The motion artifact is separate from the existing static artifact and both share the pinned Blender installation.

Run the additional pure tests with `python3 -m unittest discover -s games/arctic-leap/review -p 'test_pb12_*.py' -v`. The same path-filtered workflow automatically captures the motion evidence on relevant review-tool changes, or dispatch manually on a selected revision.

The inspected GLB contains no authored contact metadata. Offline contact metrics must report not measured without markers, and even with markers joint heads are not paw soles. Actual moving-floe contact, force, balance, clipping, transition behavior, continuous normal/slow-motion playback, idle, turns and accelerations remain outstanding. Sparse APNGs are not continuous motion certification. No reference photo retrieval, artistic acceptance or asset change. New CI and visual review pending; keep #496 open.


## Offline jump-phase evidence — partial M02

PR #610 merged. [Exact-head run 52679251471](https://github.com/wvsever/IceCrisis/actions/runs/52679251471) succeeded; static artifact 18211103401 (18,067,057 bytes) and locomotion artifact 18212180472 (7,120,762 bytes) are available. Main inspected at `308b8c58d6fa6d0165f984fa9a8f5c8dda39e46e`; owner-registered model SHA-256 unchanged. Artifact contents were not visually inspected during this reconciliation.

The optional `--suite jump` extends the existing motion runner with independently activated crouch, launch, airborne, catch and land clips. It retains approximately 24 Hz evaluated body and joint sampling, six fixed side-view original renders per clip and a sampled APNG per clip. The existing locomotion default, 1.6 m camera, sample settings and loop metric remain available. The separately versioned jump-neutral-v2 profile uses a fixed 2.4 m orthographic scale for every jump phase, retaining the original centre, direction, lighting and 2.5% body-framing margin. This explicitly revises the too-narrow v1 framing observed in the launch capture; no per-frame camera fitting or clipping exemption is used. Compare jump images only within the same camera profile. Jump endpoint distances are not loop defects. The new manifest records world-space and root-translation-relative joint differences at five prospective boundaries (crouch→launch, launch→airborne, airborne→catch, airborne→land, catch→land). Root translation is removed only; orientations are not aligned. This is not a simulation of animation transitions or blending. Vertical body extent and chest/pelvis heights, including drop from first sampled pose, support review of crouch and landing geometry; they cannot establish compression forces, impact, surface contact, trajectory, or fish-catching success.

The existing scoped workflow uses its existing pinned Blender installation and publishes a distinct `pb12-jump-HEAD` artifact containing 30 original PNGs, five sampled APNGs and a manifest. Additional unit tests exercise the suite, fixed camera profile, endpoint comparison and vertical geometry. The same 20-minute job limit applies; new render duration and framing must be verified by CI. No asset modification, runtime change, formal acceptance or independent visual verdict. M02 remains partial until continuous gameplay and actual transition evidence exist. Keep #496 open.
