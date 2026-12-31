# Decision and risk register

## Proposed decisions (owner review through planning PR)
| ID | Decision | Rationale/status |
|---|---|---|
| D01 | New games/last-bear-standing standalone game | Keeps Ice Race boat racing and Last Ice adventure separate; proposed |
| D02 | 2–8 participants including bots; private rooms first | Matches Ice Race capacity pattern; proposed, 16-player expansion deferred |
| D03 | Node.js/WebSocket server first | Existing Ice Race topology; no unnecessary cloud service; proposed |
| D04 | 60 Hz simulation, 15–20 Hz snapshots, 300s cap | Initial tuning hypotheses, not measured |
| D05 | No direct combat; same-tick final draw | Environmental survival and fairness; proposed |
| D06 | WebGPU-first, WebGL 2 compatibility | Binding repository policy, not current game support |
| D07 | Existing approved models only for release | Existing authorization boundary; exact revisions to be resolved |
| D08 | No rankings, external publishing or deployment yet | MVP scope; owner approval required |

## Risks
- R01 duplicate infrastructure: LBS-01 inventory and contract review; keep shared extraction coordinated.
- R02 unfair fractures or inaccessible escapes: LBS-02/03/06 seeded fairness, support and warning tests.
- R03 client prediction diverges on topology changes: LBS-05 snapshot revision, authoritative reconciliation and network tests.
- R04 candidate assets or unqualified AR work slip into release: LBS-07 provenance and independent LBS-10 review.
- R05 inadequate hardware evidence: LBS-10 distinguishes software and physical runs; release claims blocked until evidence.
- R06 hidden hazards on low quality/fallback: LBS-07/08 cue parity and accessibility checks.
- R07 flooding, resume abuse, insecure deployment: LBS-05 bounded transport, fencing, origin and HTTPS/WSS review.
- R08 poor retention or long rounds: LBS-09 playtest and balance before scope expansion.
- R09 parallel PR conflicts: LBS-01 ownership, pinned contracts and narrow files; no overlapping root workflow edits.

Open questions: final title/branding, exact movement and stamina tuning, map count, public vs internal distribution after MVP, supported physical device matrix, reuse/extraction boundaries after code inspection. Record owner decisions here; do not silently expand scope.

## Decisions made while implementing (for the owner to confirm)
| ID | Decision | Why |
|---|---|---|
| D09 | Shared code in `arctic-engine`, used by Arctic Rescue too | Avoids a second engine; nothing is imported from another game |
| D10 | Drift is a function of the tick, not a physics simulation | Browser and server always agree; floes do not collide, they are laid out so that they cannot touch |
| D11 | Bears never push each other | No griefing at the edge |
| D12 | Ice shrinks and breaks by a fixed schedule; the next cracks stay on the server | Fair warning without giving the plan away |

Known limits: five draws in 20 matches between computer bears; one map layout rule; no buoyancy or tilt that changes the rules; no server-side persistence, so a restart ends all rooms.

## Owner decisions, 31 December 2026
| ID | Decision | Consequence |
|---|---|---|
| O01 | Everything is in development; no release is planned | Release gates wait. They no longer block work |
| O02 | Photographic visuals with full use of WebGPU | [Shared plan](../../../docs/programme/photographic-visuals.md). No effect is dropped for the sake of WebGL 2 or before it has been measured |
| O03 | Full use of the Arctic Factory | Factory content in development builds. Replaces the earlier rule to use only approved assets in ordinary builds |
| O04 | "No limits" | Read as: no ceiling on the ambition and cost of the picture. Not read as: weaker security, hidden hazards, unlicensed sources or paid services; those would need a separate word from the owner |
