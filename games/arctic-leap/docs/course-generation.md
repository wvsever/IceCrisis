# VP-04 — versioned procedural courses

First increment; review and exact-head CI required.

- `legacy-v1`: original generation policy and seed 20261227, ten floes and nine fish. The default browser launch retains this baseline. The collision separation check now correctly treats intersecting convex outlines as zero gap.
- `curved-v2`: other seeds (for example `?seed=1`, `?seed=2`, `?seed=3`) select an alternating curved route with bounded heading variation, existing differently shaped collision models and progressively longer candidate spacing bands. Explicit profile selection is available through the generator API. Difficulty progression is a placement preference, not a proven player-skill metric.
- Both profiles preserve existing physics, index-based finish/progress, model-scale contracts and fish count. Scenery continues to use its independent seed streams. No branching, resized colliders, new hazards, or altered scoring.

Curved candidates retain adjacent forward/backward jump checks using the authoritative predictor and moving outlines. Before returning, validate the entire course, including nonadjacent floe clearance, fish clearance against every floe, and each jump against all landing surfaces. Conservative swept collision radii account for translation and rotation for broad-phase exclusion. Four deterministic complete-course attempts, each with a maximum of 300 placement attempts per floe; explicit failure rather than unvalidated fallback.

The validation horizon remains 240 seconds, gap samples every 0.5 s, jump samples every 4 s, fish samples every 0.1 s. This is sampled evidence only: neither continuous-time separation nor every seed or every possible start time is certified. The hop search is limited to a fixed pitch and discrete charge samples; individual prepared launch replays do not demonstrate an uninterrupted input-driven completion or all optional fish catches. A separate controller-replay witness with walking, charging, recovery and finish is needed before enabling branching or switching the baseline default. The models are not rescaled: variable dimensions beyond the existing two shapes require coordinated collision/render/foam changes.

Regression fixtures cover the original profile selection, three curved ten-floe seeds, repeatability, separated/overlapping/impossible gaps and sampled forward jumps replayed through the real fixed-step state machine. Physical hardware/browser capture and generation timings remain unmeasured.

VP-05/VP-06: use the existing course and floe pose interfaces; decorative ice must remain noncolliding and clear of playable routes. VP-03/VP-09: finish order, IDs, fish mapping and score contracts are unchanged. Any change to route topology must coordinate these consumers first.

Rollback: explicitly request legacy-v1 or use the original seed. No asset promotion, authority, workflow or deployment changes.
