# VPT-01C — Adult bear anatomical capture catalogue v6

Refs #667, #665, #646 and PB-12 #496. Dedicated opt-in consumer of the VPT-01B engine; no new renderer, model selector or production authority.

- slice: left full-body preview, face preview and steady gameplay (3).
- preview: 11 fixed named daylight perspective views and two actual gameplay cameras (13).
- extended: 16 additional perspective views for bilateral quarter/elevated angles, head, neck/shoulder, torso, hindquarters and limbs. Run this separately from the original preview profile to bound browser startup and evidence costs.
- reference: 17 coat-on perspective views with fixed vpt-neutral-v1 reference lighting (whole body, head and paws).
- geometry: three matched coat-disabled front/rear/left views with the same camera and light as reference.
- wireframe: one matched left-view runtime topology diagnostic, WebGL 2 only. WebGPU marks it unsupported; never substitutes a backend.
- metrics: four front/rear/left/right reference-light geometry views with actual skin-bound pose metrics, both backends.
- skeleton: four matching reference-light geometry views with actual skin-bound skeleton overlay, WebGL 2 only.
- features: ten fixed reference-light close-ups of bilateral eye centres, eyelid regions, ear bases and aggregate fore/hind digit regions. Both backends.
- isolated: eleven coat-on neutral-background perspective views (body, head and paws).
- isolated-geometry: four matching fur-disabled body views.
- isolated-topology: two left-view wireframe/skeleton witnesses, WebGL 2 only.
- full: all 29 original preview/gameplay cases, 56 reference presentation/pose/feature/isolation cases and 49 explicit PB-12 neutral anatomy requirements (134 total). Unsupported cases are reported and make the profile incomplete; never silently replace them with a preview.
- VPT_ANATOMY_CASE selects exactly one case from the chosen profile. IDs are stable; add new IDs rather than reinterpret existing ones.

Build the explicit non-release diagnostic preview as specified by VPT-01B #665, which is now merged. For the legacy stage use npm run typecheck followed by npx vite build --mode vpt-camera. For DEV/TST use the existing explicit staged selection and ARCTIC_LEAP_VPT_CAMERA=1 as documented in visual-capture.md. No legacy fallback. Run from game/:

```sh
HEAD_SHA="$(git rev-parse HEAD)" GPU_CI_BACKEND=webgpu \
 VPT_MODEL_STAGE=legacy-approved VPT_ANATOMY_MODEL_REVISION='OWNER_REGISTER_REVISION' \
 VPT_MODEL_SHA256='OWNER_REGISTER_RUNTIME_SHA256' VPT_ANATOMY_PROFILE=slice \
 npx playwright test --config playwright.bear-anatomy.config.mjs
```

For staged capture use the exact DEV/TST selection commit, revision and runtime digest (VPT_MODEL_SELECTION_COMMIT, VPT_ANATOMY_MODEL_REVISION, VPT_MODEL_SHA256). The capture engine independently verifies all model receipts. VPT_SMOKE=1 labels a smaller 640x360 viewport; full-size defaults to 1920x1080 DPR 1. Do not compare smoke to review pixels or compare different backends as pixel-identical.

The index links original PNGs and engine receipts in separate case directories under test-results/bear-anatomy. Failed or unsupported entries remain distinct and fail the selected profile. A failed camera receipt can leave a raw PNG in its case directory; it is not indexed as accepted capture evidence. The preview checks presented named camera and landmark, tick and FOV, not visibility or uncropped geometry. Review raw screenshots, actual transforms, model identity, stage and hashes. The 40-degree perspective cameras and physical distances are VPT-01B's contract, not orthographic PB-12 evidence. Spawn pose and actual framing are unverified. Low quality daylight is a fixed preview profile, not a photorealism qualification.

Full neutral cases still require coordinated actual orthographic cameras, neutral pose, common physical framing, additional landmarks and skeleton diagnostics. The merged reference illumination, geometry and WebGL 2 wireframe modes are consumed by the separate reference profiles, not counted as orthographic qualification. Do not crop or postprocess previews to manufacture these cases. No automatic fit or change of lighting between revision pairs. Reviewers must inspect original images; neither case definitions nor captured status constitutes artistic acceptance. Full matrix and exact-head runtime verification remain open; VPT-01A must separately route optional execution and original artifact handoff. No change to existing CI requirements.

Extended anatomical landmarks use existing named rig joints, fixed metre distances and explicit bilateral orbits, not mesh autofit. Missing joints fail closed; regional targets are joint-based proxies and not proven mesh visibility or feature-level eye/nose/ear/toe/claw detail. The original 13 preview/gameplay configurations and three-case slice are unchanged. The extended profile adds views, not neutral qualification. Actual runtime evidence and independent visual inspection remain required.

The new case IDs are distinct from earlier daylight and pending orthographic IDs. Capture settings request the actual diagnostic light and surface through VPT-01B. Each reference receipt must report vpt-neutral-v1, the requested surface, nonempty runtime meshes, correct shell/lock counts and wireframe binding where applicable. These are CPU-side runtime observations, not proof of pixel visibility, neutral background, all anatomical detail, editable-master topology or visual acceptance. Use VPT_ANATOMY_PROFILE=reference, geometry or wireframe with the existing explicit stage and backend selection. Do not compare images from different backends as pixel-identical. Compare matched coat/geometry images on the same backend/model/configuration and retain the original PNGs; use the wireframe only as a separate topology witness. Existing profiles are unchanged. Run bounded profiles separately.

Pose profiles use existing VPT-01B diagnosticPose settings. Metrics and skeleton share the same named camera, fixed tick, geometry surface and light; compare same-model WebGL 2 originals for the overlay difference, not cross-backend pixels. The catalogue checks actual observed mode, unique skin-bound joint names and finite transforms/projections, hierarchy edge count, four named limb measurements, clip evidence and four contact proxies. Skeleton requires a nonzero edge-matched overlay; metrics requires no overlay. Unsupported WebGPU skeleton cases are not substituted. Contact measurements are CPU shading/sole proxies, not pressure, force or final mesh clearance; no pose metrics establish a neutral posture or anatomical acceptance. Full orthographic and feature-level requirements remain separate. Use VPT_ANATOMY_PROFILE=metrics or skeleton with the existing explicit invocation; VPT-01A owns optional workflow profile routing (#692).

Feature profile uses the actual existing lid/lidlow, ear and fingers/toes rig pivots (see PB-06 rig interface and producer/bear_rig.py). Fixed physical distances, no auto-fit, no synthetic feature meshes. Lid pivots are eye-centre proxies, ear pivots are bases, and aggregate digit joints do not identify individual toes or claws. Muzzle/nose lack dedicated verified runtime landmarks. No feature-level visibility or orthographic qualification is inferred. The three-case slice remains unchanged across v2–v6; the evidence importer explicitly accepts those versions for that exact slice only and rejects diagnostic pose substitution.

The isolated profiles request the merged diagnostic environment in the actual game scene, with fixed neutral linear RGB 0.18, fog disabled, hidden non-bear roots, retained lighting and no mirror draw calls/triangles. The shared engine checks reflection draw counts and the catalogue independently checks scene receipt and overlay visibility. The actual simulated pose, materials, groom and camera remain unchanged. No background compositing, floor plane, calibration claim, orthographic projection or neutral pose is inferred. Run the separate isolated, isolated-geometry and isolated-topology profiles; compare coat and bare on the same backend/model and named view. Original PNG review remains mandatory. The three-case slice does not request or accept isolation metadata; its evidence importer accepts v6 only under the unchanged slice contract.
