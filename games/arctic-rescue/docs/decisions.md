# Decision and risk register

## Proposed decisions
| ID | Decision | Status/rationale |
|---|---|---|
| D01 | Standalone games/arctic-rescue | Proposed fifth 3D game, not a competitive mode |
| D02 | 2–4 participants, private rooms, optional bots | Proposed MVP scope; larger groups deferred |
| D03 | One shared team outcome; no weapons or PvP | Proposed cooperative identity |
| D04 | The Lost Cub first; 8–12 minute target, 15-minute cap | Proposed, playtest before freeze |
| D05 | Existing Node.js/WebSocket hosting pattern | Proposed; no new paid service |
| D06 | 60 Hz simulation, 15–20 Hz snapshots | Initial measurement hypotheses |
| D07 | Native WebGPU-first, qualified WebGL 2 compatibility | Binding repository policy |
| D08 | Approved exact asset revisions; cub approval required | Existing asset authority boundary |
| D09 | ARC-01–10 prefix | Avoid existing Arctic Leap AR workstream IDs |

## Risks
- R01 duplicate multiplayer/ice infrastructure: ARC-01 coordinates Ice Race/LBS reuse, only merged qualified contracts.
- R02 NPC path deadlocks and unrescuable terrain: ARC-02/04 route validation, bounded replanning and recovery fixtures.
- R03 griefing or guide contention: ARC-04/05 server validation, non-blocking interactions, deterministic ownership and disconnect handling.
- R04 no approved cub model: ARC-07 review-only placeholder until independent/owner approval; release blocked.
- R05 snow or graphics obscure rescue cues: ARC-07/08 cue parity and accessibility checks.
- R06 unqualified native GPU/performance: ARC-10 records software vs physical evidence; no unsupported claims.
- R07 poor cooperative pacing or mission too long: ARC-09 measured playtests and explicit timer tuning.
- R08 insecure rooms or reconnect abuse: ARC-05 origin/token/fencing/rate limits.
- R09 parallel work conflicts: ARC-01 versioned contracts and narrow ownership; coordinate with shared owners.

Open: final branding, exact cub design and approval, assistance animation, mission difficulty, bot withdrawal policy, hardware matrix and publishing destination. Record owner decisions before scope expansion; no release approval inferred.

## Decisions made while implementing (for the owner to confirm)
| ID | Decision | Why |
|---|---|---|
| D10 | Shared code in `arctic-engine`, used by Last Bear Standing too | Avoids a second engine; nothing is imported from another game |
| D11 | Breaks are planned when the mission is made, and only where the cub keeps a way to the shore | No mission that cannot be won; the plan stays on the server |
| D12 | Who leaves for good no longer counts for the end; the cub waits for another guide | Bot withdrawal policy of the MVP |
| D13 | The cub is the approved bear drawn smaller, labelled in the menu | Stand-in for review only; blocks a release |

Known limits: computer bears finish in 3:20 to 5:35, under the planned 8 to 12 minutes; one mission; one map layout rule; no buoyancy or tilt that changes the rules; no server-side persistence, so a restart ends all rooms.

## Owner decisions, 31 December 2026
| ID | Decision | Consequence |
|---|---|---|
| O01 | Everything is in development; no release is planned | Release gates wait. They no longer block work |
| O02 | Photographic visuals with full use of WebGPU | [Shared plan](../../../docs/programme/photographic-visuals.md). No effect is dropped for the sake of WebGL 2 or before it has been measured |
| O03 | Full use of the Arctic Factory | Factory content in development builds. Replaces the earlier rule to use only approved assets in ordinary builds. The stand-in cub no longer blocks anything but a release |
| O04 | "No limits" | Read as: no ceiling on the ambition and cost of the picture. Not read as: weaker security, hidden hazards, unlicensed sources or paid services; those would need a separate word from the owner |
