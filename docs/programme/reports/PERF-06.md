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
