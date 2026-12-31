# Roadmap and agent ownership

ARC-01 coordinates contracts/integration; ARC-10 is independent. ARC prefix avoids Arctic Leap AR workstream collision. The rows were written before the work began; [what exists now](#state-on-31-december-2026) is below. Each agent uses scoped PRs and records tests and handoffs.

| ID | Owner scope | Deliverable and acceptance | Dependencies |
|---|---|---|---|
| ARC-01 | Architecture and integration | Inventory latest main and shared reuse, package, fixed-step contracts, protocol, renderer, local dev, CI and regression baseline | None |
| ARC-02 | Mission and level design | Versioned mission graph/validation, The Lost Cub greybox, reachable routes, explicit extraction and failure fixtures | 01 |
| ARC-03 | Polar bear traversal and hazards | Walk/jump/swim/climb, floe drift/fracture, collision/support, exposure inputs; deterministic edge tests | 01, 02 contract |
| ARC-04 | NPC cub behavior and rescue mechanics | Deterministic pathfinding, guide transfer, assist/rescue, stamina/rest, safe extraction; contention and recovery tests | 01, 02/03 contracts |
| ARC-05 | Cooperative networking and security | Authoritative rooms, protocol/prediction, join/resume, lifecycle, validation and multi-client evidence | 01, 04 contract |
| ARC-06 | Environmental progression and companion AI | Seeded weather/hazard schedule, companion bots, solvability and difficulty telemetry; full mission automated completion | 02–04 contracts |
| ARC-07 | WebGPU presentation and asset integration | Approved adult/cub assets, ice/ocean/sky/particles, cue alignment, renderer recovery and matched captures | 01, 02–04 event contracts |
| ARC-08 | UX, audio and accessibility | Lobby/briefing, pings, rescue HUD, spectator/results and rematch; keyboard/browser tests | 01, 05 protocol |
| ARC-09 | Balance, mission expansion and replay | Canonical replay/digests, playtest metrics, network/performance budgets; later missions only after MVP acceptance | 02–08 integration |
| ARC-10 | Independent qualification | Exact-head evidence, defects, visual/security/device verification, release recommendation only | 01–09 |

## Milestones
- M0 — package, reuse inventory, versioned contracts (01).
- M1 — offline rescue greybox, deterministic mission completion and failure (02–04/06).
- M2 — cooperative private rooms, 2–4 players/bots, reconnect, results (05/08).
- M3 — integrated WebGPU (ARC-07): first version exists.
- M3b — photographic picture (ARC-07 with the Arctic Factory and the Arctic Leap rendering workstreams): packages VA and V0 to V11 of the [shared plan](../../../docs/programme/photographic-visuals.md). This is now the main work.
- M4 — independent qualification, balance and owner fun check (09/10).
- M5 — release: not planned (owner, 31 December 2026). Nothing waits for it. More missions come as separate increments once The Lost Cub plays well.

Parallelize 02,03,04,05,07,08 after 01 publishes contracts; use fixtures against pinned interfaces until implementations merge. 06/09 can design cases early. Coordinate cross-game common code with LBS and AR/WG owners; do not rely on unmerged work or create competing infrastructure. No direct main changes or overlapping CI edits. Do not auto-launch agents before M0 handoff.

## State on 31 December 2026
ARC-01 to ARC-08 have a first version in one branch, at the owner's request to implement the game. M0 to M3 are there to be reviewed; none is accepted. ARC-09 has replay digests and seeded runs but no measurements with people. ARC-10, M4 and M5 are open.

## Next
1. Left of the [findings of the review](../../../docs/programme/review-findings.md): P6 and P8, and the rest of P9. The others are fixed, not yet reviewed by someone else.
2. VA and V0 of the visuals are built: the repairs and the route for Factory content. Next is V1, a baseline on a real graphics card.
3. V2 light, then V3 ice, V4 water, V6 the shore and shelters, and V9 the cub.
4. Beside it, play with people: how long a mission takes, whether every bear has something to do.
