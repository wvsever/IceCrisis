# Independent verification and acceptance

ARC-10 independently maintains evidence/defect register. Record exact head, case, mission version/digest, seed/tick, configuration, actual backend, artifact link, hashes, outcome and limitations.

| Gate | Required evidence |
|---|---|
| Q0 | Scoped package build/typecheck, locked dependencies, local dev commands and mode-neutral contracts |
| Q1 | Unit/fixture tests: fixed ticks, route validation, NPC navigation, assist contention, hazard/support, resources, terminal state and replay |
| Q2 | Server integration: 2/4 players, bots, guide transfer, disconnect/reconnect, mission completion/failure, rematch, room cleanup |
| Q3 | Security/network: invalid commands, spoofing, flood, origin, tokens, host abuse, stale revisions, slow clients and resync |
| Q4 | Browser: real cooperative completion, failure and recovery, default actual WebGPU, forced backend/no silent fallback, device loss, compatibility |
| Q5 | Exact-head captures, approved models including cub, cue/collision alignment and independent visual review |
| Q6 | Physical-device performance, long-run stability, measured frame/tick percentiles, memory/bandwidth; agreed budgets and no critical defects |
| Q7 | Owner fun/cooperation check, mission fairness/accessibility, secure hosting and rollback, existing game regressions |

Regression cases: guide disconnect while cub follows, transfer collision, two assists on same target, blocked cub path, player/cub fall, exhausted swimmer, rescue at last tick, simultaneous success/failure, duplicate extraction, reconnect after outcome, host disconnect, replay exact digest, device loss during escort, no supported GPU. Explicitly record failed/not-run/blocked separately; do not convert software evidence into hardware claims.

CI: standard GitHub Free CPU runners for deterministic, protocol and available software browser tests; exact-head captures with actual backend. ARC-01 scopes path filters without changing mandatory existing checks. Physical-device evidence and owner release authorization remain separate gates. Missing approved cub asset blocks release, not review-only greybox tests.

## Implementer evidence, 31 December 2026
This is what the implementer ran. It is not the independent review of ARC-10, and no gate is claimed as accepted.

| Gate | State | What there is |
|---|---|---|
| Q0 | run | `npm ci`, `npm run build` (types and bundle), locked packages |
| Q1 | run | `npm test`: mission faults, a way for the cub through every break for eight seeds, calming, guide transfer, assist contention, rescue window, warmth, last-tick success, success against loss in one tick, withdrawal, cub hidden until seen, replay digest |
| Q2 | run | Rooms from two to 4, with and without bots, resume, fencing, grace time, spectators, results and another round. In Node, not with that many browsers |
| Q3 | partly | Broken and impossible messages, flood, oversize, origin, tokens kept private, seed kept private. Not run: added latency and jitter, slow clients |
| Q4 | partly, in software | `npm run test:browser`: automatic choice, forced WebGPU, forced WebGPU that must fail without WebGPU, WebGL 2, two browsers in one room, loss of the device and return to the same bear, results. Chromium only |
| Q5 | not run | Pictures and `record.json` are made; independent review is open. No approved model of a cub: blocked |
| Q6 | not run | No physical graphics card, no frame times, no long run |
| Q7 | not run | Nobody has played it for fun and balance yet |

SwiftShader drew all of this. It shows that native WebGPU starts and draws, and nothing about graphics cards or speed. In software the game chooses WebGL 2 by itself (`software-adapter`); that it chooses WebGPU by itself on a graphics card still has to be shown with `npm run test:browser -- --gpu`.

## During development
The first review found faults that the tests had missed, among them steering that stops in the second round: see the [findings](../../../docs/programme/review-findings.md). Where the table above says "run", it means that the listed tests passed, not that the part is free of faults.

No release is planned, so Q6, Q7 and the independent acceptance of ARC-10 are not blockers for work. Tests, browser checks and honest records stay. For the picture, the cases and comparisons of the [shared plan](../../../docs/programme/photographic-visuals.md#who-decides-whether-it-is-good) apply, and frame times on a real graphics card are recorded with each package from V1 on.
