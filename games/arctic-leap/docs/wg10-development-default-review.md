# WG-10 — independent evidence review after development-default activation

Review date: 29 December 2026. Refs #517 (living acceptance matrix), #345 (runtime qualification), #542 (owner-approved development default), #419 (independent visual review). This is an evidence review, not a release approval, implementation mandate or independent asset acceptance receipt.

## Disposition and exact revisions

- **Development:** WebGPU default enabled by the owner for the unreleased game; retain WebGL 2 admission fallback and strict diagnostic overrides. Release qualification remains open.
- **Inspected main:** [8b026a30891485469e291422ef9f955474f34965](https://github.com/wvsever/IceCrisis/commit/8b026a30891485469e291422ef9f955474f34965), tree `10112e12172d5e74949f9014f700d4331c8fbda3`. PR #542 is merged. Current source imports `AUTOMATIC_WEBGPU_ENABLED`, prefers native WebGPU for non-night profiles and uses bounded environment initialization with classified fallback. Night still falls back; live recovery and first-frame startup qualification are not established by this source inspection.
- **Verified historical test head:** [ccff8616a368c2cdd682b1461efd1eab37630f48](https://github.com/wvsever/IceCrisis/commit/ccff8616a368c2cdd682b1461efd1eab37630f48), tree `69ff44c1a11f224f41d4aaa2a8a96f081eb00c4c`. All six PR workflows succeeded. The inspected main tree is **different**: a comparison from test head to main includes 61 commits and changes to playable parity fixtures, receipt validation, asset loading, presentation, ocean, statistics and shader diagnostics, as well as documentation/Factory changes. Do not relabel test-head evidence as an exact-current-main receipt.
- Main push run [52619358877](https://github.com/wvsever/IceCrisis/actions/runs/52619358877) was queued at inspection and is operational readiness, not a graphics qualification run.

## Reviewed evidence (historical software CI only)

[Software graphics run 52608555274](https://github.com/wvsever/IceCrisis/actions/runs/52608555274), exact PR head above. Reviewed job conclusions, test logs and artifact listing (not raw ZIP receipt contents or image/video pixels):

| Witness | Observed result and scope |
| --- | --- |
| [WebGPU software lane](https://github.com/wvsever/IceCrisis/actions/runs/52608555274/job/162792511532) | 21 capability/playable tests and six TSL fixture tests passed. Automatic startup test passed on actual WebGPU canvas twice, asserts auto request and native reason, secure local-only startup and exit. Explicit playable and medium real scene reflection tests passed. |
| [WebGL 2 software lane](https://github.com/wvsever/IceCrisis/actions/runs/52608555274/job/162792512055) | 20 tests passed, including automatic actual WebGL 2 startup twice and explicit native rejection. Detached probe is separate from the gameplay backend. |
| GPU-10 short tape | Native software job above logs passing paired 80-tick actual-backend replay. This is not a complete successful catch and swim/climb recovery equivalence witness. |
| [Reconciliation job](https://github.com/wvsever/IceCrisis/actions/runs/52608555274/job/162799303244) | Successful exact-head reconciliation step; artifact uploaded. This is not artistic or hardware approval. |
| [Game QA run 52608555167](https://github.com/wvsever/IceCrisis/actions/runs/52608555167) | Successful workflow and final game gate; build/playtest artifacts listed. Ordinary software game QA does not by itself establish actual native WebGPU for every scenario. |

Artifacts listed and unexpired at inspection: native software `18182457397`, WebGL2 software `18181942731`, reconciliation `18182218856`, game build/evidence `18184318523`. Keep actual receipt origin, artifact hashes and scenario IDs when reviewing their bodies; listing/green jobs alone are not authenticated acceptance receipts. Test counts are not frame-rate measurements.

## Acceptance matrix delta

The full 23-row matrix lives in #517; these are deltas, not new gates. No row promoted to independent release acceptance.

| Matrix rows | Historical evidence / current limitation |
| --- | --- |
| A01–A03 | Automatic native and fallback admission verified on the historical low-quality daylight software witness; current source includes bounded environment fallback. Full first-frame rollback, complete capability requirements, exact-main evidence and physical compatibility remain open. |
| A04, A15–A16 | Two startup/exit cycles in automatic lane, plus existing WebGL lifecycle witness; native resource ownership, interrupted loading, longer repeated sessions and live recovery remain unqualified. |
| A05, A09 | Current `!profile.night` admission excludes night from native WebGPU; WG-04 and WG-01 must reconcile support and prove actual night gameplay. |
| A06–A08, A10 | Native playable/medium reflection and strict fixtures passed historically. No reviewed integrated artistic or adult bear asset approval; exact rendered asset provenance and new renderer changes need review. |
| A11–A13 | Short paired tape passed historically. Full exact-build successful catch/once-only score and deliberate miss/swim/climb/restart comparison remains outstanding. |
| A14 | Live device-loss reconstruction not qualified; detached probe/replacement tests alone are insufficient. |
| A17–A22 | Actual physical Intel/AMD/NVIDIA devices, sustained timings, loading, adaptive stability, visual review and private Keystone HTTPS deployment unavailable here. No hardware FPS targets invented. |
| A23 | Strict software lane, explicit backend assertions, receipt inventory and reconciliation passed historically. New receipt-body changes and integrated current-head evidence must be verified. |

## Next independent review order

1. Reconcile [WG-01C #566](https://github.com/wvsever/IceCrisis/pull/566) first-frame startup, [WG-02 #567](https://github.com/wvsever/IceCrisis/pull/567) detached replacement preparation and [WG-09 #568](https://github.com/wvsever/IceCrisis/pull/568) receipt hardening after their integration, without treating open PRs as merged. WG-04 #555 is open; preserve the night limitation until admission and actual native night gameplay evidence both exist.
2. GPU-10 owns complete paired catch/recovery execution; use the existing replay contracts and strict native lane. WG-10 independently reviews identical input/state/event traces, score, restart, exact build/loaded asset identity, actual completed native frames, security and negative coverage. Do not duplicate implementation or add redundant runner jobs.
3. Obtain representative physical Windows 11 Edge/Chrome observations per [runtime qualification](runtime-qualification.md) and #517. Record evidence per tested adapter and exact build, with owner-reviewed performance criteria. Software CI is not physical hardware evidence.
4. For each later review pin main, identify exact test head and tree, compare changes and invalidate affected evidence. Preserve historical runs as historical; if no exact-main qualification run exists, use a separately verified release-candidate head with reviewed equivalence or run the relevant existing qualification checks. Do not silently carry green checks across changed rendering, assets, test contracts or build inputs.

## Boundaries

No browser run or hardware test performed by this reviewer; no artifact ZIP bodies or visual frames inspected. No production code, approved model, release setting, CI workflow or authority changed. No distinct authenticated independent reviewer identity or engineering lease claimed. Keep #517 open. The owner's development default is intentional; release acceptance remains a separate decision.
