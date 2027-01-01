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
