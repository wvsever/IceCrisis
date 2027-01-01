# PERF-01 — bounded Frost capture scheduling

Baseline observed 1 January 2027 UTC using the GitHub Actions run and jobs REST endpoints. Main at inspection: `c60b335dc0541822030876cdf76b85cbbddd7afa`. Both runs were attempt 1 and successful. This is scheduling evidence, not proof of actual GPU hardware performance or independent visual acceptance.

## Baseline

| Run | Event | Workflow elapsed | Preparation queue / execution | Capture job queue seconds | Capture job execution seconds | Completed runner seconds |
| --- | --- | ---: | --- | --- | --- | ---: |
| [52960226870](https://github.com/wvsever/IceCrisis/actions/runs/52960226870) | push | 6341 s | 764 / 44 s | 3655, 5208, 2205, 3805 | 147, 119, 116, 128 | 562 |
| [53098563864](https://github.com/wvsever/IceCrisis/actions/runs/53098563864) | workflow_dispatch (REF) | 414 s | 3 / 22 s | 216, 3, 163, 2 | 153, 211, 166, 158 | 721 |

Queue = job started_at minus job created_at; execution = completed_at minus started_at. Elapsed = run updated_at minus created_at for these completed runs. Runner seconds include successful report and, when present, wake jobs; not GitHub billing or rounded admission reservations. Queue measurements mix GitHub runner availability and repository-imposed scheduling constraints: the REST timestamps alone do not identify their individual shares. Four capture lanes per run are too few for a reliable population P95. Descriptive median capture queue: 3730 s and 83 s respectively; pooled eight observations median 1210.5 s, nearest-rank P95 5208 s (small, nonrepresentative sample; not an SLO).

The workflow defines four independent lanes for the comprehensive adult-dev-initial/both catalogue but sets max-parallel to two. In the REF run, WebGPU anatomy ended at 06:11:21 UTC and WebGL2 engine started at 06:11:24; WebGPU engine ended at 06:12:15 and WebGL2 anatomy started at 06:12:17. This is direct evidence consistent with artificial two-wave serialization; the much slower push run additionally experienced severe waiting. Do not assign all wait to either the cap or GitHub.

Recent repository Actions sample: latest 100 runs, 01:01:05–06:15:04 UTC on 1 January, includes 11 Large files PR runs, 10 Arctic Engine PR runs, 5 REF scheduler QA PR runs, 6 REF evidence unit-test PR runs and 4 dispatched Remote Factory games captures. Counts alone do not prove duplicate executions or identify contention at a particular instant. Existing CI architecture documents the earlier 20-job concurrency constraint and daily regression policy.

## Scoped intervention

Allow at most four capture jobs concurrently only when the frozen plan is DEV, comprehensive, adult-dev-initial. Every other catalogue remains capped at two. The existing plan asserts exactly four lanes for both backends and two for a single backend. No extra jobs, matrix entries, changes to screenshot content or hashes, runner classes, workflow permissions, admission budgets, production guards, or mandatory checks. Preserve cancellation of superseded PR runs; do not cancel immutable revision captures or REF requests merely because another request arrived. No new infrastructure or paid capacity.

The REF registry still limits active operations and total active requests, reserves minutes and bytes, and gates dispatch on queued runs. This patch changes instantaneous runner demand (up to two extra slots for the bounded capture), not job count. This tradeoff is deliberate; if contention regresses, restore the cap and investigate scheduling or lane consolidation with PERF-02–05. Do not silently drop either backend or any of the 14 originals.

A counterfactual using run 53098563864's observed durations, immediate allocation of all four lanes after preparation, and the same final report/wake duration gives roughly 256 seconds, below five minutes. This is an estimate, not measured post-change performance. REF end-to-end admission and retrieval latency are additional and are not included. No post-change execution has yet been measured.

## Follow-up measurement and ownership

- After merge, collect exact run IDs, attempt, immutable game/model revisions, backend and catalogue scope, original artifact inventory, request/admission/dispatch/receipt timestamps, each job created/started/completed timestamp, summed runner seconds and concurrent active jobs. Compare matched before/after runs and separate REF receipt latency from artifact availability and workflow completion.
- Report median and nearest-rank P95 for >=20 comparable successful complete captures in each cohort if available; publish sample size, window and cancelled/failed counts separately. This minimum is a reporting convention, not a statistically precise tail estimate. Do not dispatch redundant workloads solely to inflate the sample. Classify queue as combined scheduling/allocation wait unless independently distinguishable. Use naturally occurring requests and reuse evidence only for identical immutable inputs.
- Success criterion: all 14 original screenshots and existing manifest/backend verification, in <=300 seconds from capture workflow creation when four runners are promptly available. Also report full request-to-receipt separately, not as the same metric. No claim until measured.
- Further PERF-01 investigation: overlapping job intervals and per-workflow queue distribution; identify duplicate push/PR triggers by head/event and actual required checks before changing them; inspect REF admission and sweep delays independently; evaluate cancellation only for provably superseded optional work. Existing required CI and security safeguards remain intact. Coordinate build, browser, evidence and capture internals with PERF-02–05.

## Iteration 2 — superseded PR scheduling and receipt distinction

PR #1062 was merged at `f9905697e6e090625e4d8b493e3eb200c99d233f`; the PR's optional visual workflow [53099618804](https://github.com/wvsever/IceCrisis/actions/runs/53099618804) succeeded, but did not exercise the complete DEV catalogue. The earlier workflow 53098563864 was green, yet REF receipt `rf-7b6e2d90-4c18-4af3-9d62-2e5b07a1c843` was FAILED with ARTIFACT_CORRUPT. Treat its 414 s as workflow timing only, not verified delivery. A new full capture has been submitted once via REF with ID `rf-6ab1f5a1-f63d-4c80-a765-0b623d5e0849` on the merged scheduling code; outcome not yet measured. Evidence integrity diagnosis belongs to PERF-05/REF evidence owners; no verifier bypass.

Repository-wide sample: 213 pull_request workflow runs created between 2026-12-31 11:55 and 13:45 UTC (three REST pages). Grouping by workflow name and head branch and sorting by creation time found 31 adjacent distinct-SHA pairs where the older run's updated_at exceeded the newer run's created_at. These are potential supersession intervals, not a measure of active runner overlap. Examples: Artwork QA 52966524529 superseded by 52970736076, Arctic Leap game QA 52960893974 by 52966325528, and visual playtesting 52964402073 by 52964503868; the older runs were cancelled. No matching REF pair appeared in that historical window; do not claim measured REF savings. On current main, four REF workflows have no concurrency policy despite the repository rule that a newer PR revision supersedes an older one. The recent 100-run sample includes repeated REF checks across distinct revisions of the same branch; these completed before their successors in the examined sample. This is preventative alignment with observed repository practice, not evidence that these four checks caused the prior long queue.

Add workflow-specific PR-number groups with cancel-in-progress for Remote Factory contracts, REF security preflight, REF evidence tests and REF scheduler QA. Push-triggered contracts/security checks keep unique run-ID groups and are not cancelled by PR updates or other main pushes. All triggers, permissions, test commands, job names, daily checks, and REF execution/admission/correlation logic stay unchanged. Distinct PRs, forks with identical branch names, and distinct workflows cannot cancel one another through these groups. Confirm latest exact-head checks after each PR update; older cancelled checks are expected. No change to immutable capture or request intake cancellation. Collect future supersession intervals, job starts and runner seconds before claiming savings.

## Iteration 3 — measured four-lane result and remove duplicate advisory runner

PR #1070 merged at `c2429e8c977fe0f5e2f75cbd2f8059312aa0de2e`. The once-submitted four-lane experiment [53100994482](https://github.com/wvsever/IceCrisis/actions/runs/53100994482), attempt 1, ran on game and selection commit `946c301ea68ddbf40b88cff5d2c0d635fd5d323b`, model revision `e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9`. GLB and levels hashes match the prior REF baseline 53098563864, but game commits differ; runner availability and other changes are confounders. UTC timestamps from Actions REST and the REF ledger/receipt:

| Stage | Timing |
| --- | ---: |
| Request created to admitted (06:30:34–06:31:14) | 40 s |
| Admission to dispatch intent | 5 s |
| Intent to workflow creation (06:31:24) | 5 s |
| Preparation job queue / execution | 2 / 24 s |
| Capture lane queues | 3, 2, 2, 2 s |
| Capture lane execution | 184, 168, 138, 152 s |
| Workflow creation to last capture lane completion (06:34:58) | 214 s |
| Advisory report job queue / execution | 52 / 4 s |
| Wake job queue / execution | 2 / 7 s |
| Workflow creation to completion (06:36:06) | 282 s |
| Request creation to terminal receipt (06:36:25) | 351 s |
| Sum of seven completed workflow job execution durations | 677 s |

All four lanes overlapped; the combined scheduling/allocation median is 2 s (n=4; no population tail claim). Workflow duration improved from 414 to 282 s (31.9%), meeting the workflow-only five-minute threshold, not the end-to-end verified delivery target. Four capture archives and one build archive existed, 56,550,776 bytes total, at observation. Do not equate archive presence or green lane checks with valid originals: the terminal receipt was FAILED / ARTIFACT_CORRUPT. Collector job [164435283389](https://github.com/wvsever/IceCrisis/actions/runs/53101496138/job/164435283389) logged `EvidenceError: decoded rig coat binding mismatch`. Refer this specific defect to evidence/model owners; do not weaken validation or re-dispatch unchanged failing inputs for benchmarking.

The advisory report job took 56 s queue plus execution (52+4) on the critical path before wake. It produces only a step summary, with continue-on-error, and is not evidence verification. The existing REF registry fixes resource_report=false, but the workflow unconditionally runs it for every comprehensive dispatch. The gateway independently retrieves attempt jobs and artifact sizes, accounts for rounded runner minutes and verifies the original evidence. Respect the REF opt-out: preserve reports for push, explicitly requested reports and non-REF comprehensive manual dispatch; skip the extra advisory runner for REF comprehensive dispatch with resource_report=false. The wake job's explicit always() remains unchanged, so skipped report does not prevent notification, including failure paths. Do not alter capture lanes, artifact retention, collector verification, mandatory CI or REF budgets. A counterfactual using the same execution and all other delays gives 226 s workflow elapsed (56 s less), not an observed after result. Re-measure once the evidence defect is fixed or a naturally occurring comparable request runs; keep workflow and verified delivery measurements distinct.

## Iteration 4 — bounded completion polling

PR #1079 merged at `4636d1eecc37d5dbef46cbced052da8c5c897bfe`. At inspection of main `5ce4c6bd02cca8ffbcad34b0697154dd9b780f73`, the REF ledger had no newer capture request than 53100994482. No post-merge measurement of advisory report removal or evidence repair is available. Do not retry the same failed evidence merely to benchmark scheduling.

Historical evidence: successful capture [53048885144](https://github.com/wvsever/IceCrisis/actions/runs/53048885144) completed 2026-12-31 23:23:33 UTC; its verified terminal receipt followed at 2027-01-01 01:20:08 (6995 seconds). That run had no completion wake job; the separate report waited 1140 s for a runner. Subsequent landscape request was admitted 22:38:35, dispatched 01:20:11, and completed with receipt 01:26:37. This illustrates the cost of delayed collection, not proof of the current wake policy's latency. The newer collector [53101496138](https://github.com/wvsever/IceCrisis/actions/runs/53101496138) started its gateway job 06:36:08, entered gateway code 06:36:17, wrote the failed receipt at 06:36:25 and completed 06:36:31; intake [53100918986](https://github.com/wvsever/IceCrisis/actions/runs/53100918986) spent 7 s between runner start and gateway code and 35 s in gateway code. Current setup is not the main measured overhead. The recovery sweep remains essential, since cron can be delayed (e.g. [53107970584](https://github.com/wvsever/IceCrisis/actions/runs/53107970584) created at 07:38:01 UTC, not a configured minute 13 or 43).

Current code polls *every* unfinished active run three times at ten-second intervals on any workflow_dispatch sweep, even if a different run notified completion. With globalActive=2, an unrelated earlier-sorted active run can therefore delay collection by up to 30 s, and spend runner time sleeping unnecessarily. This is a code-derived upper bound; no observed two-active-run sample establishes actual savings.

Pass the notifying workflow's GITHUB_RUN_ID as optional wake_run_id to the existing gateway from the three capture workflows. Treat it solely as a syntactically bounded polling hint; no direct API lookup, admission, authorization, dispatch, cancellation or evidence conclusion may derive from it. All active ledger records are still reconciled, completed runs still collected, and existing expiry/cancellation checks retained. Only the matching recorded attempt gets the existing bounded finish polling. Legacy unlabelled dispatches retain the old behavior; scheduled sweeps do not poll. Missing or malformed hints fall back to legacy handling. If a wake is coalesced, the next sweep still collects completed runs, with scheduled recovery as the backstop. Manual request recovery is unchanged. No new runner, secret or permission.

Fixture coverage checks matching and nonmatching hints, verifies an unrelated active run is checked once without sleeping, and confirms unrelated completed runs still reach a verified receipt. Existing legacy wake test remains. Actual latency improvement must be measured from naturally occurring concurrent requests; do not claim a 30-second observed reduction.
