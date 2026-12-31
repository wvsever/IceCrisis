# Independent verification and acceptance

Planning only: no tests executed. ARC-10 independently maintains evidence/defect register. Record exact head, case, mission version/digest, seed/tick, configuration, actual backend, artifact link, hashes, outcome and limitations.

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
