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


## Increment 4 — whole tapes, losses and startup faults on software, 30 December 2026

Run on [main ca01e090](https://github.com/wvsever/IceCrisis/commit/ca01e090b623f3ed185dbdc022af05838c510018) with the built game (inventory digest `be0f2350…`, 640 × 360 or 320 × 240, `DPR` 1), Chromium 159.0.8154.112 with SwiftShader for WebGPU and WebGL 2. The repairs and the cleaned-up runs were then checked again on this branch. The runs are kept in [game/qualification](../game/qualification/README.md) and are started by hand; they cost the CI nothing.

**Read this with care.** The runs were made by an agent that also wrote the repairs. It is not an independent reviewer, so no row is marked A. Software proves what the game does, not how fast, how hot or on which driver.

Words used: *software proven* — the row's own words are met on the software backends, an independent reviewer still has to accept it; *hardware* / *owner* — the quoted words cannot be met here.

| Row | Result | Evidence on the exact build | What the row still asks |
| --- | --- | --- | --- |
| A01 | software proven | `startup.spec.mjs`: twelve faults, each with automatic and forced WebGPU. No API, insecure context, no adapter, too small a limit, a hanging adapter or device request (15 s), a device lost at once or during scene construction, and an invalid scene or first frame all end in WebGL 2 with their own reason. A device lost during the first frame, and a browser without any graphics, end on the title page with advice. Forced WebGPU never changed backend. No device, canvas or audio context stayed. | nothing on software |
| A02 | hardware | Tapes: 163 and 216 pictures completed and presented, no validation error, no page error, no outside request. | "plus hardware" |
| A03 | software proven | The same tapes on the WebGL 2 that players get: same rules, score and outcome. Without either backend the title page says what is needed. | readability is judged by people (A17) |
| A04 | software proven | Eight sessions in a row; failed scene and first frame rolled back; a model that is missing, broken or cut off, followed by a good start. | cold and warm *times* are A18 |
| A05 | software proven | `sessions.spec.mjs`: medium and high in aurora, overcast, golden hour, daylight and aurora again, in one page, each with a jump and a restart, on both backends; reported quality and backend were as chosen. Low is in the CI. | nothing on software |
| A06 | hardware / people | Whole scene drawn in every session above. | "visible contact and cue consistency" needs matched review; the faint rings before a leap are drawn brighter with WebGPU, see below |
| A07 | owner | — | "Canonical approved bear", "adult candidate review" |
| A08 | hardware / people | Fish under water by day: they change at most 3 of 255 levels in WebGL and 1 in WebGPU at 0.26 m and 0.49 m, seen from 1.5 m, so the missing attenuation in WebGPU is not visible. | "temporal stability", "optical correctness" |
| A09 | software proven for function | Every light and back again, in sessions and in `live-scene.spec.mjs`, which is now mandatory in both lanes. | "exposure and readability" are judged by people |
| A10 | people | Catch, splash, landing and climb events fall on the same ticks on both backends. | "reduced-motion readability" |
| A11 | software proven | Below: identical controls, state and events at every tick. | nothing on software |
| A12 | software proven | Below: caught exactly once although the button is pressed again, safe landing, splash, swim, climb and restart, on both backends. | nothing on software |
| A13 | software proven | Below: low, medium and high, day and night, full and reduced sharpness (60%): not one tick differs. | nothing on software |
| A14 | software proven; one part hardware | `lifecycle.spec.mjs`: lost while swimming, twice in a row and once more after resuming, and lost in the air right after a catch. State and aim were unchanged, the rest of the tape matched the simulation and the fish counted once. A lost replacement ends in a panel with only Exit, and input no longer moves the game. A crash of the GPU process, which the page did not cause (reason `unknown`), was survived too. | "real driver loss" on a physical device |
| A15 | software proven | Eight sessions per backend: afterwards no canvas, no child of the game, no live device or context, no open audio context and the same number of listeners on window and document. Exit during recovery: nothing came late in 8 s, and a new session worked. | nothing on software |
| A16 | software proven | Heap after forced collection: 8 to 9 MB over eight WebGL sessions, 42 to 44 MB over eight WebGPU sessions. After a WebGPU session one closed context stays referenced until the next; it does not add up. Leases and unpublished models: `tests/asset-borrower-lifecycle`, `recovery-scene-owner`, `asset-load-transaction`. | GPU memory is not claimed |
| A18 | hardware / owner | Bytes and identical models are in the parity receipt; cancelled and failed loads under A04. | "Cold/warm loading distributions" |
| A20 | software proven for function | With times, WebGPU at low went down to 60% sharpness; without `timestamp-query` it stayed at 100%; the traces are equal. Response, recovery and hysteresis: `tests/sharpness`, `tests/resolution-timing`. | "equivalent-quality comparison" and real response need hardware |
| A23 | software proven | The live scene joined the inventory: 26 mandatory cases on WebGPU, 23 on WebGL 2; its receipts are judged by their measurements. | nothing on software |

A17, A19, A21 and A22 were not touched: they ask for independent review, sustained times, the private Keystone site and physical devices.

### Tapes

| Tape | Ticks | Events | Compared |
| --- | --- | --- | --- |
| Catch, seed 20261227 | 162 | launch 109, catch 112, land 150; 1 fish, 15 points, 5 m | WebGL 2 and WebGPU at low and at high with `replay-evidence.mjs`; low with high on each backend |
| Miss, swim and climb, seed 2 | 215 | launch 31, splash 87, climb 116; back on floe 0 | the same |

Receipt SHA-256 (first 12), WebGL 2 / WebGPU: catch low `26f8a306bfa4` / `598f2aae3c96`, catch high `ee5fb7071671` / `0cf3f07e0443`, recovery low `b40d556f5479` / `29d00cf1488d`, recovery high `cfc1805a38cf` / `ee97deb364a5`. The files themselves were local and are not kept; the run makes them again.

### Defects found

1. **Repaired.** After a WebGPU error without a loss of the device the game showed "Paused" with Resume and Restart, and neither did anything. It now says that the graphics stopped and offers Exit. Guarded in `playable-device-loss.spec.mjs`, in the session it already had.
2. **Repaired.** A model that did not arrive told the player to use another browser. The message now says to check the connection and press Start again. Guarded in `tests/startup-requirements.test.ts`.
3. **Repaired.** Pictures of the replays were meant to hide the debug timing panel, but the content policy of the built game refused the style, so the panel covered half of every WebGL picture. Pictures from before this change are of little use for a comparison.
4. **Open, for the visual review.** The rings that announce a leap fade in. WebGPU mixes light where WebGL mixes picture colours, so faint rings are clearly brighter and greyer in WebGPU. They are easier to see, not harder, but the two games differ.
5. **Open here, repaired in PR 692.** Node and Chromium round differently, so the same seed can put a fish on another spot: 2 cm away in the course of the standard captures. On this branch `landscape-aurora-medium` therefore stops at its check of the course before the first picture. With the `src` and `e2e` changes of PR 692 added, `landscape-aurora-medium` and `landscape-aurora-high` both passed on WebGPU.


## Increment 5 — one physical laptop, 30 December 2026

Run on [main 58e83e04](https://github.com/wvsever/IceCrisis/commit/58e83e04b453603c9f70f34dc1bb27e0ca7abcb1), built game with inventory digest `a269ae89…`, on one Windows 11 laptop: Intel Core Ultra 7 155H with integrated Intel Arc graphics, driver 32.0.101.6556, 1920 × 1080 at 60 Hz, on mains power, Windows power plan "Balanced". Chrome 159.0.8154.113 and Edge 159.0.4402.78. Every run first checked the adapter: WebGPU `intel` / `xe-lpg`, not a fallback adapter; WebGL 2 `ANGLE (Intel, Intel(R) Arc(TM) Graphics … D3D11)`.

**Read this with care.** The runs were made and read by an agent. It is not an independent reviewer, so no row is marked A. One laptop says nothing about AMD, NVIDIA or another driver. The game was served from localhost, not from Keystone.

### What the game does

| Run | Chrome | Edge |
| --- | --- | --- |
| Whole tapes, WebGL 2 against WebGPU, every tick equal | catch at low, medium by night, high, and without time measurement; swim and climb at low and high: 6 of 6. Again at 1920 × 1080 and high, also by night: 3 of 3 | catch at low, swim and climb at high: 2 of 2 |
| Loss of the graphics on WebGPU, a crash of the GPU process, eight sessions | 7 of 7 | 7 of 7 |
| Loss of the graphics on WebGL 2, eight sessions | 3 of 3 | not run |
| Every light at medium and high | WebGPU 2 of 2, WebGL 2 2 of 2 | not run |
| Faults at startup and models that do not arrive | 25 of 26, see below | 26 of 26, with the repaired test |

The one that failed was `lostInFirstFrame` with WebGPU forced. The test took the device away 400 ms after the first picture began, and most likely this card had finished the picture by then. The test now takes the device away with the first work of that picture. After that change the fault passed in every run: four in Chrome and two in Edge. The game itself was not changed.

### How fast

Visible window, 1920 × 1080, `DPR` 1, seed 20261227, standing still, 6 s of warm-up and then 10 or 15 s. One run at a time. The game keeps at most the last 600 pictures, about ten seconds. The screen limits every run to 60 per second.

| Browser, backend, quality, light | Time between pictures p50 / p95 / p99 (ms) | Graphics time p50 / p95 / p99 (ms) | Share of the full width | Start, first / second (ms) |
| --- | --- | --- | --- | --- |
| Chrome WebGPU low, daylight (first / second run) | 16.7 / 16.8 / 16.9, both | 14.2 / 15.6 / 16.4 and 12.7 / 15.5 / 16.5 | 0.60 and 1.00 | 3031 / 2601 and 2936 / 2911 |
| Chrome WebGPU medium, daylight | 16.7 / 16.8 / 16.9 | 13.7 / 15.6 / 16.3 | 0.85 | 2992 / 2900 |
| Chrome WebGPU high, northern lights | 16.7 / 16.8 / 16.9 | 12.2 / 16.8 / 18.4 | 0.60 | 5038 / 3791 |
| Chrome WebGL 2 low, daylight | 16.7 / 16.8 / 16.9 | 11.1 / 12.1 / 12.4 | not reported | 5989 / 1310 |
| Chrome WebGL 2 high, northern lights | 16.7 / 16.8 / 16.9 | 13.0 / 13.7 / 14.2 | not reported | 7936 / 2933 |
| Edge WebGPU low, daylight | 16.7 / 16.8 / 16.9 | 12.6 / 15.5 / 16.4 | 0.70 | 2917 / 3007 |
| Edge WebGPU medium, daylight | 16.7 / 16.8 / 16.9 | 13.4 / 16.5 / 17.6 | 0.60 | 2661 / 3187 |
| Edge WebGPU high, daylight | 16.7 / 16.8 / 16.9 | 13.2 / 15.1 / 15.7 | 0.75 | 2715 / 3733 |
| Edge WebGPU high, northern lights | 16.7 / 16.9 / 17.0 | 13.4 / 16.4 / 18.1 | 0.60 | 3765 / 3391 |
| Edge WebGL 2 high, daylight | 16.7 / 16.8 / 16.9 | 11.5 / 12.5 / 13.5 | not reported | 10067 / 2637 |

"Start" is from the button to the second tick, in a new browser profile and then again in the same page. One start each, so this is not yet a distribution. Graphics times of the two backends are measured in different ways, and the card changes its clock, so they are no contest between the backends.

**Ten minutes of play**, Chrome, WebGPU, high, daylight, walking, jumping, swimming and 27 restarts: 37 windows of about 16 s. In every window p95 was at most 16.9 ms and p99 at most 33.5 ms. 55 to 60 pictures per second were completed, restarts included. The drawn share stayed between 0.60 and 0.85, so on this laptop WebGPU at high is smooth because it is less sharp. No error, no loss.

**Open: two slow runs that did not come back.** Twice, the first WebGPU run of a series, at low, drew far below 60 per second: 13 per second in the one where that was counted, with a graphics time p50 of 63 and 65 ms although the share was already 0.60. In the same series the next run, at medium, was still at 46 per second once. Thirteen later WebGPU runs, seven of them at low, did not show it. A query of the system ran beside the second slow run, but nothing recorded what else used the graphics card at those moments, so the cause is unknown.

### What it looks like

Matched pictures at 1920 × 1080, high, same seed and tick, WebGL 2 beside WebGPU. The finds of the [software review](visual-review-2026-12-30.md) are also there on a real card, so they do not come from software rendering:

- R10: by day the WebGPU sky has large grey clouds where WebGL 2 is clear blue.
- R6: spray is clearly denser in WebGPU. After the splash it lies on the water as a flat grey patch (swim and climb, ticks 116 and 165).
- New, same cause as defect 4 of increment 4: during the jump the landing marker, drawn at 70%, is much paler on the snow in WebGPU (catch, tick 129). Before the jump it is drawn in full.

### What this changes per row

| Row | Now | What the row still asks |
| --- | --- | --- |
| A02 | Hardware seen on one Intel laptop, in two browsers | independent review |
| A14 | A crash of the GPU process and lost devices survived on a physical card | a loss that the driver itself causes; none was seen |
| A18 | One first and one second start per case, above | repeats, bytes and stages |
| A19 | Ten minutes on WebGPU at high, above | WebGL 2, battery, heat, the cause of the slow runs, targets of the owner |
| A20 | The share went down and up again during play on a real card | a comparison at equal quality |
| A22 | Intel integrated in Chrome and Edge | AMD integrated and discrete, NVIDIA discrete |

A17 (independent review) and A21 (Keystone) were not touched. Receipt SHA-256 (first 12), WebGL 2 / WebGPU at 1920 × 1080 and high: catch `e34b39f5ac21` / `58d0a1f9fe0e`, catch by night `358ed7f0521a` / `d449a0d886e3`, swim and climb `cc8494d91099` / `e69d01d30692`. The files are not kept.
