# Verification and independent acceptance

No implementation or verification is present at planning stage. LBS-10 maintains an evidence register independent of implementers. Each claim records exact head, test/case, configuration, seed/tick, backend if relevant, outcome, artifact link, hashes and limitations. Do not label planned targets as passed.

| Gate | Required evidence |
|---|---|
| Q0 | Scoped package build/typecheck, lint or repository-equivalent checks, locked dependencies and documented commands |
| Q1 | Unit tests: fixed ticks, seeded generation, bounds, spawn fairness, shrink/fracture support, stamina, fish, simultaneous elimination, hard cap and replay |
| Q2 | Server integration: 2/4/8 participants, bots, start/ready, reconnect/fencing, spectators, results/rematch, abort and room cleanup |
| Q3 | Network/security: invalid schema, sequence attacks, flood/oversize, origin, private token isolation, latency/jitter, slow client backpressure |
| Q4 | Browser: real play and elimination, controls/UI, multiple clients, default native WebGPU admission, forced backend/no silent fallback, device loss, compatibility |
| Q5 | Exact-head screenshots and manifest, approved asset provenance, cue/collision alignment and independent visual review |
| Q6 | Physical-device performance and long-running stability, measured frame/tick percentiles, memory, bandwidth; approved budgets and no unresolved critical defects |
| Q7 | Owner fun/balance check, release/access decision, secure hosting, rollback procedure and no regressions in other games |

CI: mandatory simulation and transport tests on GitHub Free CPU; head-specific browser/capture artifacts where supported. Software WebGPU and WebGL 2 identified separately. Missing native hardware evidence is a blocker for hardware performance claims, not permission to fake them. No CI workflow edits until LBS-01 scopes and validates path filters and existing required checks; no changes to other game's checks without coordination.

Regression matrix includes same-tick final draw, disconnect while swimming, reconnect after elimination, fracture beneath multiple bears, exhausted stamina at edge, fish contention, stale topology, duplicate result, host disconnect, exact repeat replay, device-loss during active round, no GPU support. Record failed/not-run/blocked separately; all acceptance requires independent review and owner release authorization.
