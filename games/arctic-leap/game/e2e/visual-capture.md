# VPT-01B shared browser capture interface (protocol 1)

Use `runVisualCapture(browser, run)` from `visual-capture.ts` in opt-in Playwright cases. This uses the ordinary verified static game preview, fixed-tick replay and existing runtime evidence helpers. No runtime capture API or state mutation is introduced.

- VPT-01A: build the pinned revision using the existing model/build pipeline, set HEAD_SHA to the exact checkout, and launch the opt-in Playwright config. Include docs/owner-approved-models.md in sparse checkouts. Its Chromium flags are inherited from software graphics CI. Collect the output directory including failures. Do not add comprehensive captures to unrelated mandatory PR checks.
- VPT-01C–E: supply explicit session settings, a course-derived input tape, and stable case IDs with exact ticks and HUD settings. Use separate sessions for different camera profiles, quality, light or backend. Existing camera profiles and actual resolved transforms are recorded; a diagnostic arbitrary-camera interface is not yet available and must not be emulated by changing authoritative state.
- VPT-01F–G: ingest capture-run.json plus original PNGs; it is an engine receipt, not the full catalogue/acceptance manifest. Retain the exact checkout, requested model revision, observed bear response digest, full asset receipts, replay identity, actual backend and camera evidence. Derive artifact references only after upload. The legacy model identity must match the pinned owner register; no other revision can satisfy the receipt.

Example, from game/ after existing verified build preparation:

```sh
HEAD_SHA="$(git rev-parse HEAD)" GPU_CI_BACKEND=webgl2 npx playwright test --config playwright.visual-capture.config.mjs
HEAD_SHA="$(git rev-parse HEAD)" GPU_CI_BACKEND=webgpu npx playwright test --config playwright.visual-capture.config.mjs
```

The opt-in witness captures the same initial gameplay view and nonzero fixed-tick HUD-free checkpoint in two fresh browser contexts, comparing course, tape, state, camera, model and original PNG SHA-256. Full review size is 1920×1080 at DPR 1; VPT_SMOKE=1 explicitly selects 640×360. Pixel mismatch is a reported failure, not silently normalized. This is a minimal engine witness, not the required anatomical/environment/animation catalogue or independent acceptance. The same browser/adapter/configuration must be used for within-run comparisons; do not require identical pixels across different backends or drivers.

Current main supports only the owner-approved bundled model for static preview. DEV/TST static selection is under ENV-03 (#622); requesting it explicitly fails. Integrate with its eventual qualified contract without any legacy substitution. Neutral diagnostic light and anatomical camera overrides likewise remain separate presentation work. The native GPU frame gate and existing shader startup are reused; the engine checks the actual matching presented frame and records browser errors/losses. A complete suite needs executed positive/negative browser evidence and independent review, not just these contract tests.
