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
