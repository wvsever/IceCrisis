# Verification and independent acceptance

LBS-10 maintains an evidence register independent of implementers. Each claim records exact head, test/case, configuration, seed/tick, backend if relevant, outcome, artifact link, hashes and limitations. Do not label planned targets as passed.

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

## Implementer evidence, 31 December 2026
This is what the implementer ran. It is not the independent review of LBS-10, and no gate is claimed as accepted.

| Gate | State | What there is |
|---|---|---|
| Q0 | run | `npm ci`, `npm run build` (types and bundle), locked packages |
| Q1 | run | `npm test`: seeded arena equal for all starts, area schedule, warning time, no overlapping floes, bounded pieces, same-tick draw, hard cap, strength, fish contention, replay digest |
| Q2 | run | Rooms from two to 8, with and without bots, resume, fencing, grace time, spectators, results and another round. In Node, not with that many browsers |
| Q3 | partly | Broken and impossible messages, flood, oversize, origin, tokens kept private, seed kept private. Not run: added latency and jitter, slow clients |
| Q4 | partly, in software | `npm run test:browser`: automatic choice, forced WebGPU, forced WebGPU that must fail without WebGPU, WebGL 2, two browsers in one room, loss of the device and return to the same bear, results. Chromium only |
| Q5 | not run | Pictures and `record.json` are made; independent review is open |
| Q6 | not run | No physical graphics card, no frame times, no long run |
| Q7 | not run | Nobody has played it for fun and balance yet |

SwiftShader drew all of this. It shows that native WebGPU starts and draws, and nothing about graphics cards or speed. In software the game chooses WebGL 2 by itself (`software-adapter`); that it chooses WebGPU by itself on a graphics card still has to be shown with `npm run test:browser -- --gpu`.

## During development
The first review found faults that the tests had missed, among them steering that stops in the second round: see the [findings](../../../docs/programme/review-findings.md). Where the table above says "run", it means that the listed tests passed, not that the part is free of faults.

No release is planned, so Q6, Q7 and the independent acceptance of LBS-10 are not blockers for work. Tests, browser checks and honest records stay. For the picture, the cases and comparisons of the [shared plan](../../../docs/programme/photographic-visuals.md#who-decides-whether-it-is-good) apply, and frame times on a real graphics card are recorded with each package from V1 on.
