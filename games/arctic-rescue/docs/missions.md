# Mission catalogue and authoring

The Lost Cub, Whiteout and Breaking Ice can be played; the host chooses in the lobby. The others are proposed. All use one set of rules: a mission is data, and has the same width and length as The Lost Cub, because the sea around it is drawn once.

| Mission | Objective | Distinct mechanic | Stage |
|---|---|---|---|
| The Lost Cub | Find one stranded cub and guide it to safe ground | Search cues, escort, safe exit | MVP |
| Breaking Ice | Bring two cubs home from fragmenting pack ice | Progressive route loss, two cubs, splitting up | Playable |
| Whiteout | Find the cub in a storm and lead it home by the shelters | Listening, little to see, cold | Playable |
| Frozen Passage | Guide teammates and targets through a narrow ice route | Coordinated climbing and traversal | Later |
| The Long Swim | Escort exhausted bears across open water to safe land | Rest stops, exposure management | Later |
| Arctic Exodus | Evacuate an entire bear group | Multi-stage rescue and escalating weather | Later |

## Mission data contract
Versioned declarative definition: ID, schema version, ruleset compatibility, seed, topology/map, spawn zones, target IDs and initial status, ordered objective graph, hazard schedule, safe zones, permitted assistance, optional pickups/rest points, failure conditions, timer and accessible cue IDs. Validate before starting; no arbitrary executable scripts or client-supplied mission definitions. Server selects pinned definitions and records digest in replay.

The MVP mission has explicit states: search, establish guide, escort, recovery/regroup as necessary, extraction, resolved. Server alone advances objectives. Target guide transfer and rescue events have stable IDs and idempotent application. The extraction zone must be reachable by cub locomotion, not merely by adult jumps. All required targets enter and remain safely extracted; no double counting or extraction through walls. Stage transitions cannot strand the last required target with no recovery path.

Authoring gates: bounded topology, valid references and spawn safety, objective reachability, deterministic hazard schedule, bot-assisted completion across a seed corpus, human playtest, cue readability and exact-head evidence. Provide scenario fixtures for missing guide, blocked route, teammate rescue, reconnect mid-escort, simultaneous extraction/failure, timer expiry and mission abort. Later mission catalogue is not a release commitment.

## Places for the missions
Each mission names a landscape composed with the [Arctic Factory](../../../arctic-factory/README.md) and its weather as light states. The mission file keeps only the names; what bears can stand on stays in the rules. The Lost Cub gets a drift field, two shelters, the remains of a camp as a landmark, and the shore. Later missions can use the glacier front, the harbour settlement or a night with aurora.
