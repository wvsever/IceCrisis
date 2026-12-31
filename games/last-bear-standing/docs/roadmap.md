# Roadmap and agent ownership

Each workstream uses a scoped PR and updates its owned document with tests, explicit dependencies and blockers. LBS-01 coordinates shared interfaces and integration; LBS-10 is independent. The rows were written before the work began; [what exists now](#state-on-31-december-2026) is below.

| ID | Owner scope | Deliverable and acceptance | Dependencies |
|---|---|---|---|
| LBS-01 | Architecture and integration | Inventory current main, establish package, pure sim contracts, protocol/renderer boundaries, local dev, CI routing and regression baseline | None |
| LBS-02 | Ice topology | Seeded arena, shrinking and deterministic fracturing, support continuity, warnings and bounded fragments; topology replay and edge tests | 01 |
| LBS-03 | Platform physics | Drift, buoyancy approximation, occupancy/load, swept collision; stable support/landing and stress tests | 01, 02 contract |
| LBS-04 | Bear gameplay | Movement, jump, swim, climb, stamina, fish, elimination rules; tests for all transitions and same-tick draws | 01, 02/03 contracts |
| LBS-05 | Multiplayer | Authoritative rooms, protocol, prediction, reconnect, spectators, bot integration, input validation/security; multi-client integration evidence | 01, 04 contract |
| LBS-06 | Progression and bots | Phase schedule, difficulty, weather rule inputs, fair spawn/bot behavior, hard cap, balancing telemetry; seeded automated playtests | 02, 03, 04 |
| LBS-07 | WebGPU presentation | Single renderer, approved model adapter, ice/ocean/particles, authoritative cue alignment, backend recovery; matched captures | 01, 02/03 event contracts |
| LBS-08 | UX and audio | Lobby, HUD, warnings, results, spectators, rematch and accessibility; keyboard/browser tests | 01, 05 protocol |
| LBS-09 | Balance and replay | Canonical replay/version/digest, regression scenarios, performance/network metrics, tuning report | 02–08 integration |
| LBS-10 | Independent qualification | Evidence/defect register, exact-head CI, multi-browser and physical-device gates, independent review; release recommendation only | 01–09 |

## Milestones
- M0 — contracts and package: LBS-01; no feature PR may invent parallel infrastructure.
- M1 — offline greybox: LBS-02/03/04/06; pure simulation produces a complete seeded match.
- M2 — private multiplayer: LBS-05/08; 2–8 clients/bots complete, spectate and rematch.
- M3 — integrated WebGPU (LBS-07): first version exists.
- M3b — photographic picture (LBS-07 with the Arctic Factory and the Arctic Leap rendering workstreams): packages VA and V0 to V11 of the [shared plan](../../../docs/programme/photographic-visuals.md). This is now the main work.
- M4 — qualification: LBS-09/10, independent defects resolved and owner fun check.
- M5 — release: not planned (owner, 31 December 2026). Nothing waits for it.

Parallelize 02, 03, 04, 05, 07 and 08 after 01 publishes versioned contracts; use fixtures/stubs under tests until upstream interfaces land, never claim integrated acceptance from stubs. 06/09 can design cases early; integrate against pinned merged revisions. No direct main changes; reconcile open PRs and preserve existing game contracts. Avoid automatically launching competing agents before M0 contract handoff.

## State on 31 December 2026
LBS-01 to LBS-08 have a first version in one branch, at the owner's request to implement the game. M0 to M3 are there to be reviewed; none is accepted. LBS-09 has replay digests and seeded runs but no measurements with people. LBS-10, M4 and M5 are open.

## Next
1. Left of the [findings of the review](../../../docs/programme/review-findings.md): P6 and P8, and the rest of P9. The others are fixed, not yet reviewed by someone else.
2. VA and V0 of the visuals are built: the repairs and the route for Factory content. Next is V1, a baseline on a real graphics card.
3. V2 light, then V3 ice, V4 water and V6 the bay with the glacier.
4. Beside it, play with people: when bears go out, how often a match ends in a draw.
