# VPT-01C — Adult bear anatomical capture catalogue v1

Refs #667, #665, #646 and PB-12 #496. Dedicated opt-in consumer of the VPT-01B engine; no new renderer, model selector or production authority.

- slice: left full-body preview, face preview and steady gameplay (3).
- preview: 11 fixed named daylight perspective views and two actual gameplay cameras (13).
- full: all preview cases and explicit PB-12 neutral anatomy requirements. Unsupported cases are reported and make the profile incomplete; never silently replace them with a preview.
- VPT_ANATOMY_CASE selects exactly one case from the chosen profile. IDs are stable; add new IDs rather than reinterpret existing ones.

Build the explicit non-release diagnostic preview as specified by VPT-01B #665, after that interface is merged. For the legacy stage use npm run typecheck followed by npx vite build --mode vpt-camera. For DEV/TST use the existing explicit staged selection and ARCTIC_LEAP_VPT_CAMERA=1 as documented in visual-capture.md. No legacy fallback. Run from game/:

```sh
HEAD_SHA="$(git rev-parse HEAD)" GPU_CI_BACKEND=webgpu \
 VPT_MODEL_STAGE=legacy-approved VPT_ANATOMY_MODEL_REVISION=<owner-register-revision> \
 VPT_MODEL_SHA256=<owner-register-runtime-sha256> VPT_ANATOMY_PROFILE=slice \
 npx playwright test --config playwright.bear-anatomy.config.mjs
```

For staged capture use the exact DEV/TST selection commit, revision and runtime digest (VPT_MODEL_SELECTION_COMMIT, VPT_ANATOMY_MODEL_REVISION, VPT_MODEL_SHA256). The capture engine independently verifies all model receipts. VPT_SMOKE=1 labels a smaller 640x360 viewport; full-size defaults to 1920x1080 DPR 1. Do not compare smoke to review pixels or compare different backends as pixel-identical.

The index links original PNGs and engine receipts in separate case directories under test-results/bear-anatomy. Failed or unsupported entries remain distinct and fail the selected profile. A failed camera receipt can leave a raw PNG in its case directory; it is not indexed as accepted capture evidence. The preview checks presented named camera and landmark, tick and FOV, not visibility or uncropped geometry. Review raw screenshots, actual transforms, model identity, stage and hashes. The 40-degree perspective cameras and physical distances are VPT-01B's contract, not orthographic PB-12 evidence. Spawn pose and actual framing are unverified. Low quality daylight is a fixed preview profile, not a photorealism qualification.

Full neutral cases require coordinated actual orthographic cameras, neutral light, neutral pose, common physical framing, additional landmarks and verified non-destructive fur-off/wireframe/skeleton modes. Do not crop or postprocess previews to manufacture these cases. No automatic fit or change of lighting between revision pairs. Reviewers must inspect original images; neither case definitions nor captured status constitutes artistic acceptance. Full matrix and exact-head runtime verification remain open; VPT-01A must separately route optional execution and original artifact handoff. No change to existing CI requirements.
