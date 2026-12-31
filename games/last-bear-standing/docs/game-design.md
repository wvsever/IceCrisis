# Game design

## Experience
Third-person, desktop-first, realistic Arctic arena; players control bears on foot, with readable jumps, momentum and swimming. Keyboard controls and camera conventions should be reconciled with Arctic Leap. No player attacks, forced pushing, or purchasable power. Shared floes may become unstable under combined load; collision behavior must not reward trapping or griefing.

## Match
Lobby with private invite link, ready status, host start and optional computer bears; initial capacity 2–8 participants including bots, with solo practice against bots. Seeded fair spawn zones, countdown, active survival, results, rematch. Elimination is permanent for the round; spectator view reveals no hidden competitive information. Last survivor wins; simultaneous last eliminations in the same authoritative tick draw. A cancelled or server-failed round is not a win. Late joins spectate or wait for next round; reconnect policy is in multiplayer.md.

## Proposed pacing (tune in playtests)
| Elapsed time | Phase | Target ice area versus initial |
|---|---|---|
| 0–60s | Exploration | 100–55% |
| 60–100s | Fracture | 55–20% |
| 100–150s | Survival | 20–6% |
| 150–210s | Critical | 6–3% |
| 210–270s | Sudden death | Remaining ice declines to zero |

The first version had 75, 45, 20 and 5 percent after each minute. The [review](../../../docs/programme/review-findings.md#last-bear-standing) showed that nobody was in danger for four minutes. For the first 60 s every new crack leaves a way out; after that it need not. From 235 s on a cracked floe melts during its warning, so the last ones do not all go in one tick.

Area percentages are design targets, not platform-count quotas. At hard cap, if multiple bears remain, declare a draw rather than arbitrarily select a winner. Ensure telegraphed hazards and viable routes before sudden death. Tune away from unavoidable elimination and excessive match length.

## Mechanics
- Floes shrink, fracture and drift deterministically; thin/overloaded floes deteriorate faster. Provide accessible visual and audio warnings with enough lead time to react.
- Bears jump between platforms, swim for limited time and climb out at reachable edges. Ice failure does not instantly eliminate swimmers.
- Stamina drains in water, recovers on stable ice; optional fish pickups restore bounded stamina. Fish cannot grant indefinite invulnerability. All pickups and collisions are server resolved.
- Wind, snowfall and waves escalate aesthetically; only explicit, server-simulated wind/current parameters may affect movement. Visibility must never hide critical landing or warning cues.
- Competitive maps start symmetrical or demonstrably equivalent. No player-specific spawn advantages; expose seeded replay for disputes.

MVP: one arena, one rule set, eight slots, local/private rooms, bots, deterministic simulation and basic readable presentation. Defer public matchmaking, ranks, persistence, variants and monetization until acceptance.

## Look and feel
The place is a bay in front of a glacier; the match moves from clear low sun to a last storm in blue dusk. See [rendering](rendering.md). Weather, light and landscape are the same for everyone and never decide a jump.
