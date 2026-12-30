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


## Increment 2 — first-frame, replacement preparation and evidence hardening

Reviewed main [c01133ca6a4c688e0c1d96a155ffef17509ba664](https://github.com/wvsever/IceCrisis/commit/c01133ca6a4c688e0c1d96a155ffef17509ba664), tree `b3bf22af269d6951baa2da85e592796a5532d3e5`, on 29 December 2026. #591 merged. #566, #567, #568 and #555 are all merged. Each of their six exact-PR-head workflows concluded success; reviewed historical native software job logs as well as both backend-lane and reconciliation job conclusions:

| Change | Exact tested head | Native software job / scope |
| --- | --- | --- |
| #566 first-frame startup | `fe132517496cd2d9beb0a18d71356da9e233843a` | [162792687394](https://github.com/wvsever/IceCrisis/actions/runs/52608606259/job/162792687394): actual playable and mirrored-scene witnesses, 21 capability/playable + 6 TSL tests passed |
| #567 replacement preparation | `ff32a7f0c8ccf4d1d23677d184f50aad920aa146` | [162793573099](https://github.com/wvsever/IceCrisis/actions/runs/52608861008/job/162793573099): same native coverage passed; replacement helper not yet called in live game |
| #568 receipt hardening | `28a938fb014b083c375c2ff3ab39811008f2c6ca` | [162794071344](https://github.com/wvsever/IceCrisis/actions/runs/52609005444/job/162794071344): core functional/security receipt negative contract passed; native 21 + 6 passed |
| #555 night fill | `82e1d68e7e4fa6fc22436b82807951cbf84aa86a` | [162799389775](https://github.com/wvsever/IceCrisis/actions/runs/52610562471/job/162799389775): native night sky and fill fixture passed; no actual native night gameplay |

All four native jobs log a passing short paired playable tape. Reconciliation jobs also succeeded (162799492375, 162805849522, 162805893495, 162812030009 respectively). These are separate historical test heads, not a single combined acceptance result. Current main differs from each tested revision; comparisons against #566 and #568 include changed game startup, presentation, assets, native scene and witness contracts. Main push run [52630998076](https://github.com/wvsever/IceCrisis/actions/runs/52630998076) was queued and is operational readiness, not graphics acceptance. No current integrated graphics result inferred.

### Matrix advancement and residual risks

- A01/A04: `game.ts` now calls `qualifyFirstFrame` on the real scene with initial state/camera, nonzero dimensions and a presentation counter before HUD/input/onReady. `first-frame-startup.ts` requires render completion, a clean validation scope, no uncaptured error, ready device and actual presentation; races loss and a 30-second asynchronous deadline. Settled failures can take the bounded automatic rollback path with fresh assets; unresolved loss/timeout and incomplete constructor cleanup fail closed. Historical positive playable witnesses strengthen normal-path evidence, not proof of every negative browser branch. WG-01D #592 remains open; startup limits beyond baseline and resize/partial-ownership qualification remain open.
- A14/A15/A16: detached preparation #567 is merged but live `game.ts` still pauses on loss, blocks Resume/Restart and has no recovery handover. Do not equate an offscreen probe or a mock owner test with real live reconstruction. #595 proposes actual handover; #593 separately tests terminal loss and explicit fresh session. Those expected behaviors must be reconciled, not both applied to the same recovery-capable scenario.
- A05/A09: #555 verifies the isolated night fill fixture; current admission still passes `!profile.night`. No native night gameplay; auto falls back without changing requested profile.
- A11–A13: current native parity remains a short tape with catch attempt, no guaranteed successful capture or complete swim/climb; do not promote complete catch/recovery acceptance.
- A23/A21: receipt-body hardening covers actual software graphics and security observations, including negative contract cases, but no real Keystone deployment/physical environment evidence.
- A06–A08/A10/A17–A22: ongoing visual/runtime changes and hardware review remain unqualified. No acceptance row marked A.

### Review contract for the pending live-loss integration (A14)

This is the independent evidence checklist for WG-02 #595 and WG-09 #593, not another implementation or CI workstream. Preserve the existing GPU-10 and GPU-09 receipt owners. Distinguish the following versioned expectations before making a witness mandatory: terminal loss (old implementation), automatic native recovery with explicit user Resume (new implementation), and terminal failure after unsuccessful replacement (negative new implementation). The old assertion that Resume always remains blocked after loss is correct only before replacement or after terminal failure. A passing historical terminal-loss witness cannot certify a live-recovery build; an automatic recovery witness cannot silently drop the negative terminal path.

| Scenario | Required observations |
| --- | --- |
| R1: loss while playing on ice | Actual bound gameplay GPUDevice lost, old generation retired; state/tick/score/course digest frozen; no input advances while recovering; distinct device and canvas, validated replacement frame before handover; explicit Resume and continued same session |
| R2: mid-jump, after catch, and in water | Preserve mode, position/velocity, jump/aim and score/event history, including exactly-once catch and recovery progression. Resume from same state; no unexplained resets. Record cosmetic discontinuities separately, not silently approve them. |
| R3: replacement unavailable, invalid or timed out | Failure reason and bounded attempts recorded; no unqualified native frame or silent backend change, no gameplay advancement, actionable exit/fresh-start path; late completions cannot publish |
| R4: exit during preparation and repeated loss | Cancel current generation; old and candidate resource cleanup attempted, no late canvas/input/audio installation, no stale callbacks; subsequent deliberate fresh session independent. Repeat after successful recovery. |
| R5: WebGL 2 control | Actual WebGL2 context; preserve its supported loss/restore semantics and do not run native-device recovery on it. |

For every executed case bind exact head/build manifest/asset bytes, actual canvas and native device identity witness (local opaque generation identifiers, not hardware fingerprint telemetry), loss injection method, event order, before/frozen/after authoritative snapshots, score/event comparison, requested and actual backend, frame validation and cleanup results. Capture screenshots/video at matched milestones for later artistic review, without treating image presence as review. Separate injected loss from actual driver faults. First prioritize R1, R3 and the WebGL2 negative control with existing bounded software lanes; add R2/R4 as targeted follow-ups with reviewed runtime cost. Physical hardware and private Keystone trials remain separate. No numeric performance targets are introduced.

Open related work at inspection: #592 startup limits, #593 terminal loss witness, #595 live recovery, #599 native lunar detail, #574 lazy startup. Their implementation/CI results are not merged or reviewed as current evidence. Prioritize reconciling #593 with #595 so the intended state machine and receipt semantics agree at the final integrated head; no duplicate issue created because owners already exist. Full successful catch and recovery pair remains GPU-10 #345.

Review boundary: source and workflow-log review, no raw artifact bodies or visual frames inspected, no physical hardware or Keystone access, no distinct authenticated independent reviewer. No release approval, policy change, runtime code or asset modifications.


## Increment 3 — live recovery integration and mandatory evidence gap

Review 30 December 2026, pinned [main 3914b50d6e11f31256feefc4bd39e133e1a2ad2d](https://github.com/wvsever/IceCrisis/commit/3914b50d6e11f31256feefc4bd39e133e1a2ad2d), tree `881418ffa3bd216287ab20b970f7294f85f769dd`. #615, #593, #595 and #599 merged. Each of the latter three had six successful workflows on its own tested head. Reviewed native job logs, both lane conclusions and reconciliation conclusions:

| Change | Historical tested head | Observed native software witness |
| --- | --- | --- |
| #593 terminal loss | `847319baa804bb34d0e66358084c7dfdc30bfb56` | [162833312842](https://github.com/wvsever/IceCrisis/actions/runs/52620444145/job/162833312842): mandatory terminal-loss/fresh-session case and short parity passed; 22 capability/playable + 6 TSL tests |
| #595 live handover | `c22d6a190d52493848c92c69f5a047cbbf5cada5` | [162834230743](https://github.com/wvsever/IceCrisis/actions/runs/52620714080/job/162834230743): paused-game recovery replacing canvas and short parity passed; 22 + 6 tests |
| #599 lunar surface | `e97519b09e96e637da1a925b382c66f7d0827bb0` | [162836359069](https://github.com/wvsever/IceCrisis/actions/runs/52621337632/job/162836359069): native sky fixture and short parity passed; 21 + 6 tests |

These are separate heads and do not establish the merged combination. Main push run [52681234032](https://github.com/wvsever/IceCrisis/actions/runs/52681234032) was queued and is operational readiness, not graphics acceptance. No artifact body or physical frame reviewed.

### Findings and disposition

1. **A14/R1 implemented, historical positive witness, integrated acceptance blocked.** Current `game.ts` wires RecoveryLifecycle and detached verified scene preparation into live handover. The historical #595 test destroys the native device after manual pause, checks state/aim/camera preservation, replacement device/canvas, first presentation, explicit Resume and exit. It does not establish loss while actively moving, all cosmetic history, repeated loss or R2/R4.
2. **P1 integration contradiction on pinned main:** mandatory `playable-device-loss.spec.mjs` still expects a permanent lost renderer and a Paused dialog with Resume/Restart buttons after loss. The new implementation presents Graphics recovery, then either recovered Paused or Graphics recovery failed with Exit. The positive and terminal expectations are not valid for the same unmodified loss scenario. #618 already replaces the old negative test with deliberate replacement-device rejection and failed-phase/frozen-state/Exit assertions. It also repairs nonzero-tick coat history (current main's CoatHistory requires consecutive ticks from its initial zero cursor). Do not duplicate #618.
3. **Evidence on the candidate fix:** #618 exact head `ad1314604558279c681ed72979ae12e2e580d089`, [graphics run 52679376623](https://github.com/wvsever/IceCrisis/actions/runs/52679376623), native [job 163029626745](https://github.com/wvsever/IceCrisis/actions/runs/52679376623/job/163029626745) logs both deliberate failed replacement and positive live recovery passed (23 capability/playable + 6 TSL tests). Both graphics lanes and reconciliation succeeded; game QA was still running. This is promising candidate evidence, not merged-main acceptance.
4. **P1 evidence gap [#636](https://github.com/wvsever/IceCrisis/issues/636):** the explicit mandatory coverage inventory requires the negative loss receipt but not `wg02-live-recovery`. Its existing attachment is before/after/loss/errors only; distinct actual canvas/device, resumed frame/tick progress and exit assertions are not retained as independently checkable body fields. Missing or corrupted positive receipts cannot fail the explicit inventory. Route to WG-09; reuse the existing positive test and WebGL control rather than adding a browser process. Require actual configured-device identity, frozen authoritative snapshot, verified replacement, Resume, cleanup and security observations in a strict exact-head contract. Coordinate #618/#616/#623 shared receipt changes. Negative and positive mandatory witnesses must coexist.
5. **A05/A09 remains blocked on current main:** `!profile.night` still excludes native night despite #599 fixture progress. #623 proposes removing the gate and requiring actual-backend canonical low-quality night evidence. Not merged; review on integration. #592 negotiated limits and #616 startup rejection remain open. No full successful catch/recovery cross-backend receipt, physical GPU evidence, Keystone deployment evidence or independent art approval.

Do not mark an acceptance row A. Prioritize #618 integration and #636 explicit positive evidence before closing R1/R3 software scope. R2 mid-flight/catch/water, R4 repeated/cancelled recovery and physical device testing remain separate. No runtime, asset, CI or release policy changes in this review.
