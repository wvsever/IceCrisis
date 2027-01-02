# PERF-06 — Independent execution performance register

**State, 2027-01-01:** Initial operational baseline recorded; five-minute Frost target not demonstrated and latest REF receipt failed. This is a DEV engineering aid, not a merge gate, certification, or release approval. No new benchmark runs were started.

Snapshot of main: `c60b335dc0541822030876cdf76b85cbbddd7afa`. Follow [root governance](../../../AGENTS.md), [CI policy](../../architecture/ci-and-regression.md), [REF gateway](../../../remote-factory/docs/gateway.md), [AE-10](../statements/AE-10.md), [AF-R05](../statements/AF-R05.md), and [VPT performance](../../../games/arctic-leap/docs/visual-playtesting-performance.md). Reuse their existing scripts, receipts and telemetry; no second scheduler, capture core or evidence ledger.

## Frost historical observations

All runs attempt 1; wall = GitHub run creation to updated_at (completion proxy); runner s = sum of actual job start-to-completion intervals, not billable minutes. Queue = job creation to start, including possible platform scheduling/concurrency constraints, not proof of GitHub-only causation. Queue intervals overlap: never sum them to estimate wall time. Captures used four lanes, but revision and original image equivalence have not been independently established.

| Run (UTC) | Exact head | Wall s | Runner s | Longest capture queue s | Build job s | Build step s | Outcome |
|---|---|---:|---:|---:|---:|---:|---|
| [52960226870](https://github.com/wvsever/IceCrisis/actions/runs/52960226870), Dec 31 | 15dee42356f1b1df22a860653523e47701dca9fb | 6341 | 562 | 5208 | 44 | 5 | Workflow success; historical baseline, no independent PNG inspection |
| [53048885144](https://github.com/wvsever/IceCrisis/actions/runs/53048885144), Dec 31 | 8c0e405aa2d9add73d40de91f8190ed8480feec4 | 3131 | 521 | 1412 | 22 | 4 | Workflow and REF success, 14 receipt pictures |
| [53098563864](https://github.com/wvsever/IceCrisis/actions/runs/53098563864), Jan 1 | c60b335dc0541822030876cdf76b85cbbddd7afa | 414 | 721 | 216 | 22 | 5 | Workflow success; REF FAILED ARTIFACT_CORRUPT |

| Job/step | Historical queue s / run s / capture adapter s | Earlier REF success | Latest REF failure |
|---|---|---|---|
| Prepare | 764 / 44 / n/a | 433 / 22 / n/a | 3 / 22 / n/a |
| WebGPU engine | 3655 / 147 / 92 | 298 / 139 / 100 | 3 / 211 / 148 |
| WebGPU anatomy | 2205 / 116 / 75 | 485 / 132 / 92 | 2 / 158 / 107 |
| WebGL2 engine | 3805 / 128 / 56 | 982 / 105 / 68 | 163 / 166 / 95 |
| WebGL2 anatomy | 5208 / 119 / 80 | 1412 / 119 / 71 | 216 / 153 / 117 |
| Report | 196 / 8 / n/a | 1140 / 4 / n/a | 3 / 5 / n/a |
| REF callback | n/a | n/a | 2 / 6 / n/a |

Historical and latest workflow archive totals: 52,450,067 and 56,550,840 bytes (four capture archives plus one build). Historical build 20,960,464 B; latest build 20,885,156 B. Capture publication steps 1–2 s historical and 1–3 s latest; build transfer steps 1–3 s. Capture lane locked dependencies 2–4 s in both; pinned browser/dependency setup 17–36 s historical and 19–33 s latest. Latest REF ledger counts 16 rounded runner minutes, vs 721/60 = 12.02 unrounded workflow job-minutes; do not confuse either with billing. Intake/collection overhead is tracked separately (36 + 18 actual job seconds for the latest request).

Workflow wall decreased 93.5% while raw runner execution rose 28.3%; neither proves an optimization. All four adapters took longer, with changed heads/models and contention uncontrolled. Build step unchanged at 5s. No-queue planning illustration for latest DAG (22 + max(211,158,166,153) + 5 + 6 = 244s) assumes all four lanes start together, ignores dispatch, scheduling and retrieval, and is not an observed successful benchmark.

## REF end-to-end timeline

Sources: [successful 14-picture receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-f207e630-2cd1-4b72-8438-03e9aeaf24b3.json), [latest failed receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-7b6e2d90-4c18-4af3-9d62-2e5b07a1c843.json), [append-only events](https://github.com/wvsever/IceCrisis/tree/remote-factory/responses/events/rf-7b6e2d90-4c18-4af3-9d62-2e5b07a1c843), [request commit](https://github.com/wvsever/IceCrisis/commit/7807cb0444b2ea01f7482172ca01089933e4e92a), [intake](https://github.com/wvsever/IceCrisis/actions/runs/53098515696), [collector](https://github.com/wvsever/IceCrisis/actions/runs/53099262546). UTC Jan 1:

| Milestone | Time | Delta from preceding row s |
|---|---|---:|
| Client-declared request creation | 06:07:00 | — |
| Request commit timestamp (proxy; not client acknowledgement) | 06:07:43 | 43 |
| Intake workflow created | 06:07:45 | 2 |
| Admission event | 06:08:09 | 24 |
| Dispatch intent | 06:08:11 | 2 |
| Capture workflow created | 06:08:13 | 2 |
| Run correlation event | 06:08:22 | 9 |
| First capture archive created (WebGPU anatomy) | 06:11:15 | 173 |
| Last capture archive created | 06:14:46 | 211 |
| Capture workflow completed (updated_at) | 06:15:07 | 21 |
| Terminal receipt updated (FAILED) | 06:15:23 | 16 |

Client-declared creation to terminal outcome 503s; commit to outcome 460s; commit to first capture archive 212s. Publication is not verified accessibility. The collector run was green, but the canonical error is ARTIFACT_CORRUPT and the response has no artifact or picture entries. The cause is not yet isolated (do not assume original PNG corruption). Ledger observation of RUNNING at 06:15:19 is not actual runner start. Prior successful receipt creation to update 10,265s; workflow completion to receipt 6,995s, showing historical collection exposure. Do not retry merely to get a better number: diagnose the retained archives first.

Latest request parameters: DEV Frost, both backends, adult-dev-initial mapped to comprehensive. Resolved revision `e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9`, selection/game commit as above, GLB SHA-256 `493f6f32ec488970f829a7ca326e3072f96830895c18e130dc12a90ecbc556ad`, levels SHA-256 `30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c6c5b13f4fe4a32f522d990`. Actual backend and PNG integrity need independent original verification; adapter logs report separate backend labels and capture successes, not a substitute for the failed receipt.

## Existing capture profiling (latest run, ten logged sessions)

Source: job logs [GPU engine](https://github.com/wvsever/IceCrisis/actions/runs/53098563864/job/164426205244), [GPU anatomy](https://github.com/wvsever/IceCrisis/actions/runs/53098563864/job/164426205266), [GL2 engine](https://github.com/wvsever/IceCrisis/actions/runs/53098563864/job/164426205253), [GL2 anatomy](https://github.com/wvsever/IceCrisis/actions/runs/53098563864/job/164426205229), existing vpt-performance JSON lines.

| Lane | Browser startup s (min–max) | Combined game startup s | Screenshot API s per PNG | Node worker lifetime peak RSS bytes |
|---|---:|---:|---:|---:|
| WebGPU engine | 0.133–0.223 | 42.71–45.83 | 0.851–0.912 | 370515968 |
| WebGPU anatomy | 0.102–0.174 | 28.54–29.41 | 0.614–0.658 | 401682432 |
| WebGL2 engine | 0.131–0.192 | 28.86–29.76 | 0.632–0.652 | 356229120 |
| WebGL2 anatomy | 0.162–0.212 | 30.24–32.68 | 0.701–0.774 | 408539136 |

The combined game startup dominates these browser sessions, not browser launch or screenshot API. Static asset preflight in first GPU engine session 17.96s versus 2.12s in the second; not a controlled cache comparison. Screenshot API includes readback/compositor/encoding, not PNG encoding alone. Worker RSS excludes browser/preview/GPU and may include prior sessions. Model load, adapter/device init, shader compile, GPU allocation, browser-tree memory, and independent artifact download/extraction/hash timings are **not separately measured here**. Use existing VPT sidecars/process sampler and shared engine debug timers before adding any new instrumentation. No physical GPU throughput inferred.

## Common fixed-view operational baseline

Reuse [AE-10 views](../baselines/views.json) (1280x720, ordered full parts), [original baseline manifest](../baselines/pictures-a8557de5.json), [historical hardware measurements](../baselines/speed-before.md) and existing `games.capture` / `landscape.capture`. These workflow observations come from GitHub job timestamps and log-reported part and picture counts, not independent PNG inspection. Different parts are different workloads; future games register one part and reuse this table. No forced new pre-refactor images.

| Game/factory, part | Run | Wall s | Main-job queue s | Main-job run s | Build s | Draw/check s | Upload s | Count | Archive bytes |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Arctic Leap, arctic-leap-light | [53070799503](https://github.com/wvsever/IceCrisis/actions/runs/53070799503) | 131 | 3 | 126 | 22 | 93 | 1 | 3 | 3783860 |
| Ice Race, ice-race-slalom | [53070801528](https://github.com/wvsever/IceCrisis/actions/runs/53070801528) | 149 | 3 | 145 | 42 | 80 | 3 | 3 | 5314068 |
| Arctic Rescue | [53070803450](https://github.com/wvsever/IceCrisis/actions/runs/53070803450) | 366 | 2 | 363 | 24 | 325 | 2 | 8 | 8933762 |
| Last Bear Standing | [53070379840](https://github.com/wvsever/IceCrisis/actions/runs/53070379840) | 533 | 24 | 507 | 30 | 465 | 1 | 8 | 8947399 |
| Last Bear Standing | [53073253432](https://github.com/wvsever/IceCrisis/actions/runs/53073253432) | 554 | 3 | 551 | 47 | 491 | 1 | 8 | 8947417 |
| Last Ice, last-ice-1 | [53070805823](https://github.com/wvsever/IceCrisis/actions/runs/53070805823) | 1034 | 2 | 1029 | 22 | 996 | 1 | 5 | 6169535 |
| Arctic Factory, fjord-glacier/golden-hour | [53068329810](https://github.com/wvsever/IceCrisis/actions/runs/53068329810) | 368 | 3 | 354 | — | — | — | 1 (receipt) | 2597181 |

First three and Last Ice use head `2aeefe8b40c54ccdc64b78736cd5ac5e0448b6f5`; Last Bear Standing heads `17595343ad7de0fb4f0ec065146709eb0dd0a86f`, `2a4be9eb876278bf453519504d82c3a474593489`; landscape head `2cf95f56172a34a8d232761a1833c730d9f53659`. [Landscape receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-c7044067-d40d-4ea2-b2ef-ef1f6b5c85db.json) reports successful delivery at 01:26:37Z, request created 22:29:50Z Dec 31 (10,607s). It waited for admission/dispatch for much longer than its workflow execution; exact split not yet measured. Other fixed-view rows are manual workflow runs, not proof of REF delivery. Missing parts of the catalogue remain unmeasured operationally; reuse routine captures as they arrive. Registry includes all five games plus Arctic Factory, not a sixth game called Arctic Factory.

## Register and comparison conventions

Maintain one observation per request/run/attempt/profile/part; attach exact source/game/model/selection SHAs, dependency closure and original hashes, actual backend and adapter/device/driver/software class, browser and OS versions, runner class, resolution/DPR, quality, ordered case IDs, camera, light, scene seed, replay/tick, cache disposition, artifact IDs/expiry and receipt status. For physical hardware use the existing AE-10 separate speed baseline; never pool with software WebGPU or WebGL2.

| Metric | Clock/source | Current coverage |
|---|---|---|
| Submission | client start to push acknowledgement; Git commit time only proxy | proxy latest |
| Admission | commit/event to ADMITTED | latest |
| Dispatch | intent to run creation; admission to intent separately | latest |
| Runner waiting | each job created to started; dependency-ready separately if available | all above |
| Dependencies/build | named step durations; cache hit/miss | Frost steps and fixed-view build; cache disposition not collected |
| Browser initialization | VPT browser-startup | latest Frost |
| Model load / WebGPU init / shader compile | shared engine debug timers, exclusive intervals | missing separate measurements |
| Screenshot generation | capture API incl. encode/readback; adapter total separately | latest Frost, fixed-view draw/check aggregate |
| Artifact publication | upload step and archive created time | above |
| Artifact retrieval | connector discovery, download, ZIP extraction, hash, display timings separately | missing |
| Total elapsed | request submission to verified originals usable; receipt time separately; failures tracked | terminal receipt only |
| Runner minutes | sum job seconds /60 and per-job rounded separately, include gateways for end-to-end | partial above |
| Peak resources | worker lifetime RSS, process-tree RSS, CPU/GPU memory scopes separately | worker RSS only |
| P50 / P95 | matched cohort, report n and window, nearest-rank percentiles | insufficient samples |

Use existing routine DEV runs first. For an optimization assertion, compare control and candidate with identical non-treatment inputs; pin both revisions and document the intended change. Reuse an existing valid control when all conditions match. Keep actual original full-resolution screenshots and compare hashes or decoded pixels as appropriate; inspect visual differences, do not disable effects or silently substitute a backend. Repeated sessions within one run are not independent workflow samples. For small n publish individual values/ranges; use P50 from at least five comparable independent runs as descriptive and P95 only from at least 20 (prefer 100), with sample count and clear limitations. Do not trigger 20 runs just to populate a dashboard. Track queue separately by time window and repository demand. For software vs physical GPU follow AE-10. No new mandatory approval, baseline render obligation or certification.

## Open defects and integration order

| ID | Priority | Observed defect / next action | Owner interface |
|---|---|---|---|
| D01 | Highest | Latest green run has ARTIFACT_CORRUPT and no usable receipt. Diagnose original retained ZIPs, case manifests, hashes and collector exception; do not bypass verification. Coordinate in #876; no repeated captures until diagnosis or expiry. | PERF-05 / AF-R05 / REF-07 |
| D02 | High | 36–87 minute historical lane queues and 19-minute report queue; quantify concurrency, dependencies and runner availability independently. Reuse CI-01 policy, remove avoidable report-only allocations if existing owners can preserve results. | PERF-01 / CI-01 |
| D03 | High | Last Ice level 1 draw/check 996s at 2s runner queue; profile scene and frame work using AE-10, preserve same views/quality. | PERF-04 / AE-10 / game owner |
| D04 | High | Latest Frost adapter steps 95–148s and repeated game startup 28.5–45.8s. Investigate deterministic compatible-session reuse, then shared renderer startup; retain fresh witnesses. | PERF-03 / PERF-04 / AE-09 |
| D05 | Medium | Capture lane browser/dependency setup 19–33s; verify exact build/browser reuse and cache invalidation; build step alone only 5s. | PERF-02 |
| D06 | Medium | First archive at 212s from commit but no verified individual delivery; separate per-archive availability from terminal completeness, preserve hashes and avoid transferring build archives. | PERF-05 |
| D07 | Medium | Missing separate model/device/compile/memory/retrieval timings; extend existing telemetry only if needed, not a new benchmark infrastructure. | PERF-02–05 / AE-10 |
| D08 | Medium | Exact-head checks for latest run green; daily run [53073330332](https://github.com/wvsever/IceCrisis/actions/runs/53073330332) failed on another head. Do not infer all-main regression status; existing owners investigate. | CI-01 / INT-01 |

Sequence: fix D01 alongside scheduling analysis; then build/cache and browser changes on distinct ownership paths; then renderer resource changes via AE owners; then evidence publication and bounded matched verification using existing REF/AE-10. PERF-06 owns this register and cross-run interpretation only. Avoid competing edits and duplicate workflows. Prefer reusing already-running captures; at most two full suites at once per existing policy. A targeted DEV improvement may merge under root governance; exact-head CI review and measurement are for detection, not a new merge gate.

## Target status

- Normal screenshot workload <=600s: several workflow-only observations fit, Last Ice does not; complete verified end-to-end target not established.
- Frost 14 screenshots <=300s with sufficient runners: not demonstrated. Prior successful receipt took 10,265s; latest terminal failure took 503s. First archive availability is promising, not proof of accessible originals.
- Runner cost: latest 721 vs historical 562 actual seconds, no demonstrated reduction.
- Photographic quality and original evidence: preserve existing full quality; no image inspection or independent integrity verification performed in this review.
- No new execution or code changes in this increment. Continue by updating this register from existing evidence, only initiating a focused comparison if it answers an unresolved engineering decision.

## Iteration 2 — integrated implementation review (2027-01-01 UTC)

PR [#1068](https://github.com/wvsever/IceCrisis/pull/1068) merged at ce787871dda933335849e13a805c624af9327571; its [exact-head large-file check](https://github.com/wvsever/IceCrisis/actions/runs/53099977558) passed. This review is pinned to main 946c301ea68ddbf40b88cff5d2c0d635fd5d323b. Historical tables above are retained as observations at their original snapshot, not current statuses.

| Workstream | Merged change | Independent assessment |
|---|---|---|
| PERF-01 | [#1062](https://github.com/wvsever/IceCrisis/pull/1062) | Four concurrent lanes operational in integrated run below; end-to-end outcome pending. [#1070](https://github.com/wvsever/IceCrisis/pull/1070) open for stale REF PR check cancellation, with successful exact-head checks in the observed run inventory. |
| PERF-02 | [#1065](https://github.com/wvsever/IceCrisis/pull/1065) | Fixed-view fresh path exercised on PR; cache warm reuse not measured. [#1069](https://github.com/wvsever/IceCrisis/pull/1069) open, scoped PR smoke reduction is a distinct workload, not a full-capture optimization. |
| PERF-03 | [#1063](https://github.com/wvsever/IceCrisis/pull/1063) | Last Bear Standing opt-in process reuse, default unchanged. Matched original-image and timing evidence pending. |
| PERF-04 | [#1064](https://github.com/wvsever/IceCrisis/pull/1064) | Shared texture yield improvement; affected-game quick checks and engine check green at PR head 23e716bcf1fdb75473c1b4aeefeae70b4f0cdb38. No measured renderer speedup; Frost does not yet exercise that shared preparation path. |
| PERF-05 | [#1066](https://github.com/wvsever/IceCrisis/pull/1066) | Concurrent archive collection and verification-only gateway merged. Exact PR-head REF evidence and contracts checks passed. No measured post-change collector improvement yet. |

### Integrated Frost capture: active observation, not completed benchmark

[Run 53100994482](https://github.com/wvsever/IceCrisis/actions/runs/53100994482), attempt 1, [request rf-6ab1f5a1-f63d-4c80-a765-0b623d5e0849](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-6ab1f5a1-f63d-4c80-a765-0b623d5e0849.json). Client creation 06:30:34, workflow created 06:31:24. All four capture jobs created 06:31:51. Same model revision, GLB and levels hashes and request parameters as 53098563864; game and selection commit changed to reviewed main, so not a strict matched-image performance comparison. No duplicate request started.

| Lane | Previous queue s | Integrated queue s | Integrated start UTC |
|---|---:|---:|---|
| WebGPU engine | 3 | 2 | 06:31:53 |
| WebGPU anatomy | 2 | 2 | 06:31:53 |
| WebGL2 engine | 163 | 2 | 06:31:53 |
| WebGL2 anatomy | 216 | 3 | 06:31:54 |

Preparation succeeded (24s execution, 2s job queue). Four jobs simultaneously active: bounded scheduling change confirmed. Longest observed lane wait 216 -> 3s; median of four lanes 83 -> 2s. These are descriptive values for these runs only, not population percentiles. Historical two-wave execution was consistent with max-parallel=2; do not attribute all historical waits to the repository cap. At retrieval, workflow in progress, response still QUEUED (last updated 06:31:27); no terminal result, no completed elapsed time, no new artifact integrity or photographic quality claim. Read this request again on completion instead of starting another capture. A workflow under 300s and verified receipt delivery are separate outcomes; report both, as well as request-to-verified-original access.

### D01: precise collector failure

[Collector 53099262546, job 164428313968](https://github.com/wvsever/IceCrisis/actions/runs/53099262546/job/164428313968) log at 06:15:25 UTC:
```text
evidence: EvidenceError: decoded rig coat binding mismatch
rf-7b6e2d90-4c18-4af3-9d62-2e5b07a1c843: FAILED ARTIFACT_CORRUPT
```
This narrows the defect to semantic evidence validation, not proven transport corruption. PERF-05's PR #1066 independently reported a successful 3.18s connector download of WebGPU anatomy artifact 18385143692, matching ZIP digest and three 1920x1080 PNG receipt hashes; this is their observation, not a second download or image inspection by PERF-06. It does not establish every lane's binding validity. The PR reports historical quality=low: native screenshot dimensions must not be conflated with high photographic quality. Retain the requested/actual quality in future comparison rows; do not reduce it to meet a target.

AF-R05 / PERF-05 should reconcile the capture producer's decoded rig/coat binding against the validator and frozen model selection, replay validation on the existing archives, and preserve the original failed receipt. Do not waive identity checking, silently replace images, or claim the new transfer optimization fixes the binding issue. Distinguish a valid image ZIP with invalid provenance from physical ZIP corruption. Existing PERF-05 changes optimize transfers and disposable output I/O only; D01 is still open pending successful verified delivery. Use issue #876 for coordination.

### Existing PR checks: avoid misclassifying workload changes as improvements

* [53099618804](https://github.com/wvsever/IceCrisis/actions/runs/53099618804), PERF-01 head 8bc5c4224a4098a6181a1671f23bf035f8ecd00a: two engine witness lanes only, 181s workflow elapsed, 302s summed successful job execution (12+162+128), queues 3/2s, adapter steps 88/96s. No comprehensive 14-picture claim.
* [53099775603](https://github.com/wvsever/IceCrisis/actions/runs/53099775603), PERF-02 head 183206dcbccfd9cb607d08e926ad13ea92f04edb: Last Bear Standing PR fresh build path, 535s workflow elapsed, main job 527s by API (timestamps), queue 6s. Checkout 7s, dependencies 5s, build/verify 2s, browser setup 27s, draw/check 467s, upload 2s, post-browser-cache 10s; Chromium cache miss in logs. Eight pictures reported. PR smoke is not proof of main-dispatch exact-build cache reuse. Earlier fixed-view "build" observations aggregate installation/build/browser work; compare individual phases only where available. Prior baseline values 465/491s draw/check are different heads and cannot establish a controlled improvement. Do not compare shortened PR #1069 smoke directly against all eight views to claim renderer speedup.

### Next verification

1. Reuse integrated run 53100994482; record terminal receipt, actual capture durations, runner seconds, first/last artifact timestamps, collector phase timings and exact original evidence integrity. If it fails, classify the actual exception before any retry.
2. Keep scheduling, exact-build cache, opt-in browser reuse, texture preparation and artifact collector changes independently attributable. Existing fixed-view runs can be used if their actual input/quality/backend and baseline match. Do not dispatch redundant benchmark workloads just to fill sample counts.
3. D03 Last Ice remains the primary cross-game execution-side bottleneck. D04 repeated Frost game startup remains a separate issue. The current report makes no production acceptance claim and adds no owner gates.

No additional render or test run initiated in this increment; no local runtime or independent original-image inspection performed. Current exact-head main check inventory includes successful contracts and daily-start, plus the active Frost jobs; this does not prove the full daily regression suite is green.

## Iteration 3 — completed integrated benchmark (2027-01-01 UTC)

PR [#1076](https://github.com/wvsever/IceCrisis/pull/1076) merged at 0c665cb29fb5d739ef1de163b9f4739e559919de; [exact-head CI](https://github.com/wvsever/IceCrisis/actions/runs/53101406040) passed. This review is pinned to main da04cf59f59eba54b906a45a8c37b12b9a996bbd. No new capture dispatched.

### Frost: workflow target reached; receipt still failed

[Run 53100994482](https://github.com/wvsever/IceCrisis/actions/runs/53100994482), attempt 1, exact game and workflow head 946c301ea68ddbf40b88cff5d2c0d635fd5d323b. Same registered Frost revision and GLB/levels hashes as 53098563864. Different game commit and uncontrolled runner conditions: operational comparison, not a matched rendering benchmark.

| Metric | Previous 53098563864 | Integrated 53100994482 |
|---|---:|---:|
| Workflow creation to updated_at (s) | 414 | 282 |
| Workflow creation to last capture job completed (s) | 397 | 214 |
| Longest lane queue (s) | 216 | 3 |
| Summed successful job execution (s) | 721 | 677 |
| REF rounded runner minutes (ledger) | 16 | 16 |
| Prepare job (s) | 22 | 24 |
| Build step (s) | 5 | 6 |
| First capture archive (s from run creation) | 182 | 164 |
| Last capture archive (s from run creation) | 393 | 211 |
| Request creation to terminal REF receipt (s) | 503 | 351 |
| Terminal receipt | FAILED | FAILED |

Observed wall duration decreased 31.9% versus previous and 95.6% versus historical 52960226870. Summed actual job duration decreased 6.1% versus previous but remains above historical 562s; ledger reservation/accounting is not billed minutes. The <=300s workflow target is met in this observation, NOT the complete verified end-to-end screenshot target. Four-lane allocation is confirmed. No new quality or backend claim from archive metadata alone.

| Lane | Queue s | Execution s | Capture adapter s | Chromium/OS setup s |
|---|---:|---:|---:|---:|
| WebGPU engine | 2 | 152 | 115 | 21 |
| WebGPU anatomy | 2 | 168 | 123 | 18 |
| WebGL2 engine | 2 | 138 | 103 | 20 |
| WebGL2 anatomy | 3 | 184 | 147 | 21 |

Prepare 24s, four lanes 642s total, advisory report 4s and callback 7s = 677s. Advisory report queued 52s after all captures ended, then callback queued 2s and ran 7s. PERF-01 [#1079](https://github.com/wvsever/IceCrisis/pull/1079) proposes honoring resource_report=false for this REF path. This removes a specific avoidable allocation while preserving independent REF accounting; no post-change saving measured yet. Simple counterfactual 282 - 52 - 4 = 226s assumes all other timing unchanged; not a forecast.

[Request receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-6ab1f5a1-f63d-4c80-a765-0b623d5e0849.json) and [events](https://github.com/wvsever/IceCrisis/tree/remote-factory/responses/events/rf-6ab1f5a1-f63d-4c80-a765-0b623d5e0849), UTC:

| Milestone | Time |
|---|---|
| Client-declared request creation | 06:30:34 |
| Request commit ec00f0e9dd764e727d91e6adc26bb657c62ace52 | 06:30:41 |
| Admission | 06:31:14 |
| Dispatch intent | 06:31:19 |
| Workflow creation | 06:31:24 |
| First capture archive created | 06:34:08 |
| Last capture archive created | 06:34:55 |
| Last capture job completed | 06:34:58 |
| Workflow completion proxy | 06:36:06 |
| Failed terminal receipt | 06:36:25 |

Commit to admission 33s, admission to dispatch intent 5s, intent to workflow creation 5s, commit to first capture archive 207s, commit to terminal receipt 344s. Workflow completion to receipt 19s. No verified picture delivery time; receipt has no artifacts or picture entries. Do not equate archive publication with usable evidence.

### D01/D06 — collection transport measured; binding mismatch reproduced

[Collector 53101496138, job 164435283389](https://github.com/wvsever/IceCrisis/actions/runs/53101496138/job/164435283389) ran 23s, with 3s job queue. Logs:

| Artifact | Lane | ZIP bytes | Download s |
|---|---|---:|---:|
| 18387025040 | WebGPU anatomy | 7142883 | 1.519 |
| 18386940632 | WebGPU engine | 10720390 | 1.537 |
| 18386446348 | WebGL2 engine | 10675989 | 1.759 |
| 18386253109 | WebGL2 anatomy | 7126356 | 2.322 |

Discovery 0.000s as logged; individual transfer sum 7.137s; observed concurrent transfer wall 3.859s. Total evidence ZIPs 35,665,618 B; separate build 20,885,158 B; total 56,550,776 B. Comparing transfer sum to wall illustrates overlap, not a measured sequential control. Terminal validation failed with the same `EvidenceError: decoded rig coat binding mismatch`. No successful verification duration available. D01 remains highest priority; inspect producer/validator schema and actual decoded rig/coat identity from retained archives before authorizing a repeat, with PERF-05/AF-R05 and relevant Frost owners. Keep the failed receipts. No bypass or weakening. Transfer success does not prove original-image integrity or validity of semantic provenance.

PERF-05 [#1074](https://github.com/wvsever/IceCrisis/pull/1074) merged selective original retrieval. Its author reports a historical successful receipt witness: original 1920x1080 face PNG from 53048885144, artifact 18365790214, 2.499s download plus 35ms archive hash, 4ms extraction, 39ms PNG verification and 11ms write/readback; 79.2% fewer transferred evidence bytes than all four ZIPs. This is their independently reported historical witness, not execution of the merged utility or a new PERF-06 binary inspection. D06 partial progress; early verified delivery from current failed requests remains unavailable.

### D04 — paired browser comparison: no practical benefit yet

[PERF-03 #1071](https://github.com/wvsever/IceCrisis/pull/1071), [run 53101187834, compare job 164434334670](https://github.com/wvsever/IceCrisis/actions/runs/53101187834/job/164434334670), exact head 5dc9e38ed1651ec3a06b4fda0221d6d1c118b335. Same runner, checkout, eight ordered Last Bear Standing views, 1280x720, common build/browser; fresh-first. Hosted comparison succeeded; logs report eight equal or nearly equal original image pairs, zero nonmatching, both eight-picture capture inventories successful. Artifact 18386587691 (17,914,860 B). Full workflow 980s; comparison job 976s, paired capture step 931s. This is one experimental pair, not routine capture latency or a physical GPU benchmark.

| Measurement | Fresh | Reused |
|---|---:|---:|
| Capture orchestration elapsed ms | 463133 | 460940 |
| Command tree elapsed s | 465.971 | 463.528 |
| Peak sampled process count | 28 | 28 |
| Peak sampled summed RSS bytes | 4600578048 | 4521844736 |
| Peak sampled Chromium-named RSS bytes | 4153208832 | 4095193088 |

Observed orchestration reduction 2.193s (0.47%); sampled summed RSS reduction ~1.7% (shared pages counted repeatedly, not unique memory or GPU allocation). The result is too small to justify default process reuse from one pair. Keep fresh default; only run reversed-order pair if it would change a decision, not just for a marginal optimization. No independent extraction or visual inspection by PERF-06 in this increment. PERF-03 [#1081](https://github.com/wvsever/IceCrisis/pull/1081) redirects effort to immutable Frost stage-resolution reuse while retaining fresh contexts and validation. This is a more relevant startup hypothesis, not a measured improvement.

### Other programme integration

| Work | Status and independent interpretation |
|---|---|
| PERF-01 [#1070](https://github.com/wvsever/IceCrisis/pull/1070) | Merged REF PR supersession. No measured cancellation savings claimed. #1079 open for advisory runner. |
| PERF-02 [#1069](https://github.com/wvsever/IceCrisis/pull/1069) | Merged one-view PR smoke. [53100983618](https://github.com/wvsever/IceCrisis/actions/runs/53100983618) wall 115s, job 111s, draw/check 65s. Previous eight-view PR 535s wall/527s job/467s draw. Observed CI workload reduction 78.5% wall; distinct workload, not renderer improvement or complete capture equivalence. |
| PERF-02 [#1072](https://github.com/wvsever/IceCrisis/pull/1072) | Merged checksum-bound landscape package cache. [53102168196](https://github.com/wvsever/IceCrisis/actions/runs/53102168196) fresh PR path succeeded in 258s workflow; main job 254s, queue 3s, Blender unpack 12s, generation 118s, renderer install 15s, draw/check 87s. Exact-head engine and contracts green. No warm package cache hit measured; do not compare this PR with a different scene as a speedup. #1078/#1080 open for preparation/sparse checkout. |
| PERF-04 [#1075](https://github.com/wvsever/IceCrisis/pull/1075) | Merged per-attempt shared renderer startup instrumentation. Prior head afa6abc had engine/Ice Race/games-on-foot failures; corrected head 6d738b4 passed engine [53101975298](https://github.com/wvsever/IceCrisis/actions/runs/53101975298), Ice Race, games-on-foot, Last Ice and Arctic Leap quick checks. Native hardware and new runtime phase measurements pending. Instrumentation excludes first rendered frame and specialized Arctic Leap startup. |
| PERF-05 [#1074](https://github.com/wvsever/IceCrisis/pull/1074) | Merged receipt-driven selective download; original historical witness reported. Current D01 unresolved. |

D03 Last Ice remains open: 996s draw/check with 2s queue, no newer matched full-level capture found. D07 instrumentation gaps reduced by merged telemetry but separate observed model/load/compile timings still missing. D08 full daily regression status not established by individual green checks. No independent original-image inspection in this iteration; no population P50/P95 asserted.

**Decision:** treat 4m42s as a measured workflow milestone, not successful delivery. Concentrate on semantic receipt validation, then remeasure one necessary integrated full capture after correction. Use the existing pipeline, no separate benchmark queue, no new routine DEV approval or certification. Avoid more full Frost executions solely for performance numbers until the recurring provenance failure is explained.

## Iteration 4 — retained original replay and coat-provenance diagnosis (2027-01-01 UTC)

PR [#1085](https://github.com/wvsever/IceCrisis/pull/1085) merged at 9ab327e8e39246a5355cc2468a45307aba3ff770; exact-head large-file check succeeded. Source snapshot inspected initially at 5ce4c6bd02cca8ffbcad34b0697154dd9b780f73, report branch based on bd3dc3dbc746dd7a85de6f4d81bbb8dfcdcba67d. All measurements below are from retained historical artifacts or identified existing runs; no duplicate Frost capture dispatched.

### D01: independent original-byte verification

Reused [53100994482](https://github.com/wvsever/IceCrisis/actions/runs/53100994482), attempt 1, checkout 946c301ea68ddbf40b88cff5d2c0d635fd5d323b. Downloaded all four original evidence ZIPs via authenticated Actions connector, materialized the original bytes locally, and checked against the archive digests previously returned by the authenticated listing.

| Artifact ID | Lane | ZIP bytes | SHA-256 | Original PNGs |
|---|---|---:|---|---:|
| 18386940632 | WebGPU engine | 10720390 | `5564f64d79b9cd3ac2c8cc0ed6b7f547f834e4a454b32ab7559020983ee2488c` | 4 |
| 18387025040 | WebGPU anatomy | 7142883 | `448029ed64909292b1723044667d5b99c1e38d02e1c28974d51adb3d7a600d89` | 3 |
| 18386446348 | WebGL2 engine | 10675989 | `9f0f0470b8612a3a259c3760f065feed22a29afd6f8e4765e1b0ca09194f9d26` | 4 |
| 18386253109 | WebGL2 anatomy | 7126356 | `a8aae1123c4372ce371cd312e6c09fa4d3b8bddc4ab018ef4aef4d2ef7707454` | 3 |

Independent local checks passed:

- All four complete ZIP digests and ZIP CRC checks; exact embedded transport file-set coverage (excluding index itself), file byte lengths and SHA-256 values.
- Build-origin run ID, attempt, stage, game commit, selection commit, revision, GLB hash; SHA-256 of each build inventory against its origin receipt.
- Each original PNG SHA-256 and length against its capture receipt; actual PNG decoding at 1920x1080 (14/14).
- All capture receipts bind the admitted Frost revision, GLB and levels hashes, with matching static and recorded runtime asset entries. Duplicated frame provenance agrees with each capture witness, original image hash and recorded tick. Frame graphics status ready and recorded graphics backend/context agree with requested backend (7 WebGPU, 7 WebGL2). These are receipt consistency checks, not independent instrumentation of the physical GPU.
- Inspected a reduced contact sheet of all fourteen decoded originals: all expected gameplay, face and side compositions present, recognizable bear/ice/ocean and HUD where intended; no blank frame apparent. No full-size photographic acceptance, pixel-equivalence judgement or physical GPU measurement. Every receipt recorded **quality=low**; resolution does not establish high-quality rendering.

This is independent original-byte verification and an isolated replay of the failing predicate, not a successful replay of the complete repository verifier. The canonical REF response remains FAILED with zero delivered pictures; no receipt mutation, altered image or acceptance record. Retain all original archives outside Git.

### D01: reproduced contract mismatch across both backends

The actual [collector log](https://github.com/wvsever/IceCrisis/actions/runs/53101496138/job/164435283389) reports decoded rig coat binding mismatch. Its exact checkout c2429e8c977fe0f5e2f75cbd2f8059312aa0de2e contains [verify_rig_extension](https://github.com/wvsever/IceCrisis/blob/c2429e8c977fe0f5e2f75cbd2f8059312aa0de2e/games/arctic-leap/game/ci/vpt_transport.py#L85-L88), which requires a valid integer shellSkeleton when surface=coat. The current reader still contains that predicate. Applying the unchanged expression to all fourteen original frame receipts reproduces the failure deterministically:

| Case family | Backend | Frames | Observed surface | Drawn shell layers | Drawn locks | Decoded instance.shell present | rig.shellSkeleton | Existing predicate |
|---|---|---:|---|---:|---:|---|---|---|
| Engine first/second, spawn/tick-2; anatomy gameplay steady | WebGPU | 5 | coat | 0 | 43,392 or 43,456 | no | null | fails 5/5 |
| Same gameplay cases | WebGL2 | 5 | coat | 23 | 0 | no | null | fails 5/5 |
| Anatomy preview face/left | WebGPU | 2 | coat | 4 | 1 | yes | 0 | passes 2/2 |
| Anatomy preview face/left | WebGL2 | 2 | coat | 4 | 1 | yes | 0 | passes 2/2 |

All fourteen frames recorded five decoded skinned mesh bindings (indices 0–4, skeleton 0). No shellSkeleton value was fabricated or removed for this replay. The null in gameplay is not equivalent to no rendered coat: the actual graphics observations distinguish GPU locks and WebGL2 layers.

Producer source at the capture checkout confirms the architectural distinction:

- [bear-coat.ts](https://github.com/wvsever/IceCrisis/blob/946c301ea68ddbf40b88cff5d2c0d635fd5d323b/games/arctic-leap/game/src/rendering/bear-coat.ts#L17-L38) uses the shared engine Coat; native mode enables simulated locks, and drawn() reports layers/locks.
- [bear-provenance.ts](https://github.com/wvsever/IceCrisis/blob/946c301ea68ddbf40b88cff5d2c0d635fd5d323b/games/arctic-leap/game/src/assets/bear-provenance.ts#L233-L265) separately observes an optional explicit shell mesh, verifying its decoded material/geometry source when supplied.
- [bear-rig-provenance.ts](https://github.com/wvsever/IceCrisis/blob/946c301ea68ddbf40b88cff5d2c0d635fd5d323b/games/arctic-leap/game/src/assets/bear-rig-provenance.ts#L79-L95) emits null shellSkeleton unless a supplied skinned shell is actually observed; checks skeleton and bind matrix for supplied shell.
- The [existing rig unit fixtures](https://github.com/wvsever/IceCrisis/blob/946c301ea68ddbf40b88cff5d2c0d635fd5d323b/games/arctic-leap/game/ci/test_vpt_transport.py#L289-L309) cover a valid explicit shell and a wrong skeleton ID but not these two valid-looking gameplay representations.

Root cause of the repeated **predicate rejection** is now isolated to conflating coat presentation with the presence of the optional decoded diagnostic shell. This does not establish that every runtime shared-engine fur resource is independently cross-bound by the current producer. Do not fix by globally accepting null or by treating shellLayers>0 as evidence of a decoded shell (WebGL2 gameplay disproves that inference).

**Owner remediation contract (AF-R05 / PERF-05 with Arctic Leap and shared fur owners):**

1. Cross-bind actual coat representation to frozen case and backend, exact decoded model and runtime shared coat witness; distinguish gameplay shared-engine locks/layers, explicit diagnostic shell, and non-coat diagnostic surface. Validate representation-specific invariants, not a guessed backend-only default.
2. Keep strict decoded shell-to-skeleton binding for explicit shell; reject absent, malformed or wrong skeleton ID when that representation requires one. Shared-engine path requires an appropriate positive runtime witness rather than simply waiving shell verification. Preserve all existing model, clip/mixer, material, scene, archive and original PNG checks.
3. Exercise positive fixtures for both real gameplay representations and both diagnostic previews; negative fixtures for missing/forged representation witness, inappropriate backend/case, missing required shell, mismatched skeleton or altered provenance. Use the retained four real ZIPs as an independent replay input. If existing schema lacks required representation proof, keep historical failure and add versioned producer evidence rather than retroactively inventing provenance.
4. Only after owner correction, run complete verifier against retained evidence and one necessary corrected full capture. A new success must use its own new immutable receipt; do not overwrite historical failed receipts. No new routine DEV approval requirement.

D01 remains open (diagnosed with retained evidence, not repaired). D06 partial: transport and original PNG integrity independently verified, current canonical verified delivery still fails.

### D03: Last Ice performance work and visual regression

[PR #1101](https://github.com/wvsever/IceCrisis/pull/1101) merged static geometry batching/culling, depth passes, shadow and geometry optimizations. Author reports five level-2 places averaged 1,218 -> 491 draws/picture (59.7% fewer), software screenshot checks and tests. [PR #1107](https://github.com/wvsever/IceCrisis/pull/1107) merged further lighting and adaptive sharpness changes; exact-head [Last Ice quick run 53110043438](https://github.com/wvsever/IceCrisis/actions/runs/53110043438) succeeded. However, open [PR #1113](https://github.com/wvsever/IceCrisis/pull/1113) explicitly documents broken thin lit strips, ineffective slope shortcut and the need for sharpness recovery; its author reports software checks, not WebGPU shader execution. This is a material visual-regression risk, not an accepted optimization. D03 remains open until exact 1280x720 level-1 fixed-view set and quality/backend/model are compared to baseline 53070805823 (996s draw/check). Draw-count reduction is useful but not equivalent to end-to-end or GPU-frame speedup, and adaptive resolution must be reported separately. Coordinate with Last Ice owner/PRG-15; do not duplicate implementation or count reduced quality as a win.

### Current workstream reconciliation

| Work | Evidence/status at inspection |
|---|---|
| PERF-01 | #1079 merged (skip unnecessary advisory runner for REF); no new complete comprehensive Frost run. #1111 open: targeted completion wake polling hint, no live concurrent savings yet. |
| PERF-02 | #1078/#1080 merged: smoke preparation and sparse checkout. #1114 open: exact staged Frost DEV build reuse for trusted-main manual dispatch, not REF (explicit build_run=off); no warm matched result. |
| PERF-03 | #1081 merged immutable stage resolution reuse. #1119 open: optional ordinary daylight preview scene reuse and matched originals; no full Frost measurement. Default fresh process unchanged. |
| PERF-04 | #1083 merged Arctic Leap first-presentation instrumentation. #1116 open scalar renderer readiness accessors; no measured frame improvement. |
| PERF-05 | #1084 merged provisional lane retrieval with strict lane verification. #1117 open exact-input reuse of already SUCCEEDED receipts; correctly excludes failed newer Frost responses. No live provisional witness or new successful Frost receipt. |
| PERF-06 | Independent original replay and exact failing predicate documented here; no validator or renderer edit. |

New request [rf-8e620aec-5574-42bd-a5d3-654f21729cb8](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-8e620aec-5574-42bd-a5d3-654f21729cb8.json), [run 53111038051](https://github.com/wvsever/IceCrisis/actions/runs/53111038051), was active at inspection (08:08:13 workflow creation; requested 08:07:34 UTC). It targets Last Bear Standing, WebGPU, DEV, exact game 5ce4c6bd02cca8ffbcad34b0697154dd9b780f73, not Frost. Reuse its eventual outcome for normal-workload measurements; no duplicate dispatch.

The <=300s Frost workflow milestone remains 282s, but complete successful evidence delivery target remains unproven. Retained originals and a specific diagnosis now replace the previous missing independent-original evidence; full provenance/photographic and physical GPU assessment remain unverified. No new workflow execution, paid resource, binary repository addition, or new governance gate in this increment.

## Iteration 5 — verified game delivery and residual scheduling latency (2027-01-01 UTC)

PR [#1125](https://github.com/wvsever/IceCrisis/pull/1125) merged at 81fbd2d60db2b2a43f2b50864804fec81b349f56; exact-head large-file check succeeded. Review pinned to main 18c4c2ade84ad663cfaf98bd99a2160e027cd8ca. No new run dispatched.

### Complete Last Bear Standing REF capture

[Run 53111038051](https://github.com/wvsever/IceCrisis/actions/runs/53111038051), attempt 1, exact game/workflow head 5ce4c6bd02cca8ffbcad34b0697154dd9b780f73. [Canonical SUCCEEDED receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-8e620aec-5574-42bd-a5d3-654f21729cb8.json), DEV games.capture, Last Bear Standing, WebGPU, eight 1280x720 originals. [Ledger events](https://github.com/wvsever/IceCrisis/tree/remote-factory/responses/events/rf-8e620aec-5574-42bd-a5d3-654f21729cb8).

| Milestone | UTC | Elapsed from declared request (s) |
|---|---|---:|
| Declared creation | 08:07:34 | 0 |
| Request commit 258391ad4624c15eb58b7d7ac9a66d341b1f6ea5 | 08:07:46 | 12 |
| Admission | 08:08:08 | 34 |
| Dispatch intent | 08:08:11 | 37 |
| Workflow creation | 08:08:13 | 39 |
| Capture job created | 08:08:15 | 41 |
| Capture job started | 08:08:28 | 54 |
| Archive published | 08:15:11 | 457 |
| Capture job completed | 08:15:16 | 462 |
| Callback job created | 08:15:17 | 463 |
| Callback job started | 08:19:16 | 702 |
| Collector workflow created | 08:19:21 | 707 |
| Callback job completed | 08:19:22 | 708 |
| Capture workflow updated_at | 08:19:23 | 709 |
| Collector job started | 08:21:07 | 813 |
| SUCCEEDED receipt updatedAt | 08:21:24 | 830 |

Workflow 670s; request to verified terminal receipt 830s (commit to receipt 818s). Capture job 408s execution, 13s queue. Notification job 239s queue + 6s execution. [Collector 53112209474](https://github.com/wvsever/IceCrisis/actions/runs/53112209474/job/164468461723) 105s job queue + 20s execution; collector log reports SUCCEEDED. Callback and collector queue alone total 344s (41.4% of declared request elapsed). Raw capture workflow runner time 414s (408+6); collector adds 20s, intake excluded. Ledger rounded 8 runner minutes, not actual billed usage. Archive creation is not automatically equivalent to verified delivery. The 600s normal workload target is missed by 230s despite successful rendering and verification. Arithmetic sensitivity: subtracting the two observed post-capture queue waits yields 486s, holding all else constant; this is neither an observed result nor a guarantee that a safe architecture can eliminate these waits.

PERF-01 [#1111](https://github.com/wvsever/IceCrisis/pull/1111) has since merged targeted completion wakes; this run predates it. Open [#1137](https://github.com/wvsever/IceCrisis/pull/1137) reclaims completed reservations during blocked intake. Neither is a measured elimination of callback/collector runner allocation. Keep notification and gateway trust boundaries; investigate already-authorized completion-event recovery/collection and queue-aware admission with PERF-01/REF owners rather than granting capture jobs ledger write authority. Track request-to-archive and request-to-verified-receipt separately.

### Independent binary verification and capture-phase evidence

Downloaded original Actions artifact 18391010733 (8,957,087 B) through authenticated connector and materialized bytes locally. SHA-256 `4a52b8c13e1ed4d8ee0ea41f067bc0bc29ff0c6288a554f3dd256d3b4657e87b` matches both Actions listing and terminal receipt. ZIP CRC passes, inventory exactly eight PNGs plus part.json and record.json. part.json good=true, both JSONs match exact admitted game commit with no tracked changes. All eight PNG byte counts and hashes match terminal receipt and embedded part/record rows; all decode as 1280x720, with recorded backend webgpu, gpu google swiftshader, done=true, no problems. Original-byte integrity independently established, not independent visual acceptance or physical GPU measurement.

The byte-identical baseline views.json blob d4e8b8bf0c8942f077873a65ac626eb58e09 is shared by the two historical Last Bear Standing heads and this head (resolved views SHA-256 6448a2b8b8a7cab3b3f7fa15eac6fb61725f08f570955b09166147d036347ae9). Eight case IDs, catalogue resolution and recorded backend agree; rendering implementation/model/quality and runner conditions are not independently controlled across revisions. Therefore compare operational draw/check observations only: 465s and 491s historical versus 357s here (23.2% and 27.3% lower respectively), not causal speedup. Current main may differ substantially from this older captured head.

Exact current job steps: checkout 6s, locked dependencies 4s, input identity 1s, build 1s, browser/OS setup 28s, draw/check 357s, cache save 1s, upload 1s. Both exact build and Chromium binary cache misses in logs; sparse checkout successful. No warm reuse claim. Full capture log says 354s for eight pictures; embedded orchestration elapsed 352.725s (different measurement boundary). Fresh process, eight launches, eight contexts, two lanes, three frames, lens 58; no failed sessions.

| Per-session phase | Sum across 8 sessions (s) | Range (s) | Median (s) |
|---|---:|---|---:|
| Ready | 682.975 | 57.810–102.470 | 92.877 |
| Browser launch | 1.591 | 0.134–0.265 | 0.206 |
| Context | 0.119 | 0.007–0.028 | 0.013 |
| Screenshot | 2.688 | 0.245–0.453 | 0.329 |
| Verify | 3.026 | 0.274–0.631 | 0.355 |
| Cleanup | 0.900 | 0.069–0.153 | 0.123 |
| Total case elapsed | 691.300 | 58.559–103.362 | 93.956 |

Ready is 98.8% of summed session elapsed; overlapping lane times are not wall time. Ready includes page/game initialization and frame completion, not a pure GPU or startup-only measurement. Prior paired browser process experiment showed 0.47% improvement; this evidence likewise favors readiness/scene/render optimization over launch or encoding. Node RSS 310091776 B is not total browser or GPU memory. Physical GPU profiling remains separate.

### Other programme progress and risks

- D01: current vpt_transport.py still contains the same decoded rig coat binding predicate; latest successful Last Bear Standing receipt does not exercise Frost. No newer Frost receipt in the response inventory. PRG-08 [#1127](https://github.com/wvsever/IceCrisis/pull/1127) changes gameplay GPU locks to authored grooming; this adds importance to a representation-specific witness and exact-input capture. Do not equate fur improvements with correction of provenance validation. D01 open; retain prior original replay and coordinate correction before a new comprehensive capture.
- D03: [#1113](https://github.com/wvsever/IceCrisis/pull/1113) merged the Last Ice shadow/quality recovery repair, with author-reported software picture checks and no WebGPU shader execution at PR submission. [#1131](https://github.com/wvsever/IceCrisis/pull/1131) merged once-per-camera/frame visibility calculation. Author reports alternating cloud CPU script times 19.0/19.5ms before, 16.1/17.2ms after, means 19.25 -> 16.65ms (~13.5% lower), identical draw/triangle counts; not independent image equivalence or physical GPU speed. No matched full level-1 fixed-view delivery against 996s baseline yet. [#1130](https://github.com/wvsever/IceCrisis/pull/1130) adds Ice Race pass/material timings; use PRG-15/AE-10 instrumentation rather than separate profiler. [#1135](https://github.com/wvsever/IceCrisis/pull/1135) author reports mock stage preparation counts 300 -> 100 with unchanged height submissions; not measured FPS.
- PERF-02 #1114 merged staged Frost cache for manual dispatch; [#1139](https://github.com/wvsever/IceCrisis/pull/1139) proposes explicit REF staged-auto policy, warm use still unmeasured. D05: latest full Last Bear Standing cache misses and cheap 1s build mean exact-cache restore must demonstrate net benefit.
- CI smoke [53115188025](https://github.com/wvsever/IceCrisis/actions/runs/53115188025), #1110 exact head 58ee67796af8b69a47c82dcd78b54dffa21e75c7, succeeded in 103s workflow, 99s main job, 2s job queue, 4s browser/dependency setup, 71s one-view draw/check. This is a reduced smoke workload, not full capture. [#1136](https://github.com/wvsever/IceCrisis/pull/1136) proposes opt-in on-demand compilation for smoke only; verify real completed frames and uncaptured GPU errors, preserve normal full rendering path.
- PERF-03 #1119 merged optional preview scene reuse experiment, matched Frost result still outstanding. PERF-04 #1116 merged scalar readiness accessors; [#1140](https://github.com/wvsever/IceCrisis/pull/1140) proposes preparation deduplication, not measured startup improvement. PERF-05 #1117 merged opt-in exact-input verified evidence reuse; no new avoided dispatch measured. D06 partial: full game receipt succeeded and all eight PNGs independently verified; complete Frost delivery still blocked.

**Decision:** maintain separate scorecards for actual game capture, notification/collection wait, verified delivery, and physical GPU performance. Prioritize D01 representation-specific provenance repair and D02 post-capture runner latency; use existing PERF-01 and game-owner workstreams. No redundant captures, pipeline modifications, new approval requirements or paid resources. No visual inspection of this Last Bear Standing archive in this iteration.

## Iteration 6 — views shared over runners (2 January 2027)

From the start of the run to the archive, on hosted runners with 4 cores, software WebGPU. These times say nothing about a graphics card.

| Capture | Before | Now | Run |
|---|---:|---:|---|
| Frost, 14 pictures of 1920×1080 on WebGPU and WebGL 2 | 414 s, later 282 s | 218 s | [53340794906](https://github.com/wvsever/IceCrisis/actions/runs/53340794906) |
| Charge Rage, 8 views, drawing part only | 1161 s | 187 s for the slowest share with its setup; 411 s from the start to the archive of a pull request, which draws four shares at a time | [53342885056](https://github.com/wvsever/IceCrisis/actions/runs/53342885056) |
| Last Bear Standing, 8 views | 357 to 491 s of drawing | 367 s with waiting for runners, 176 s for the slowest share | [53344045480](https://github.com/wvsever/IceCrisis/actions/runs/53344045480) |
| Bear Left Rally, 8 views | not possible | 164 s | [53344043130](https://github.com/wvsever/IceCrisis/actions/runs/53344043130) |
| Last Ice, level 1, 5 views in three shares | 1034 s | 414 s | [53344040678](https://github.com/wvsever/IceCrisis/actions/runs/53344040678) |

Last Ice is divided in five since, one view each, as the way to a view takes longer than its picture. Installing the renderer for a landscape view takes 3 to 6 s; it took up to 178 s, for packages that the runner already has.

A whole build of AF-LANDSCAPE-006 from nothing takes 258 s on 4 cores (334 s before), and 34 s when its steps are kept and nothing changed. Of the steps, the glacier mesh and the sea ice take longest, side by side about 115 s each.

The limits of the gateway had refused 25 of the first 55 requests and made the others wait about 40 minutes in the middle case. They were raised the same day.
