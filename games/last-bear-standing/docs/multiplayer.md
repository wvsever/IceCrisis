# Multiplayer, protocol and security

Use Ice Race's Node.js/WebSocket room model as the reference. Scope initial deployment to private invitation rooms. No external service or cloud cost assumption. Separate versioned protocol and endpoint/port; do not break Ice Race clients.

Proposed messages: client join/reconnect, ready, start (host), input batch (sequence, bounded tick range), spectator/rematch intent; server welcome (private resume token), room phase/roster, authoritative snapshot (tick, ack, ruleset, topology revision), ordered topology/elimination events, result, refusal. Specify runtime schema, limits, version negotiation and compatibility before implementation. Use reliable ordered delivery, periodic full snapshots and gap/resync handling; never assume a delta can reconstruct state without its base. Initial snapshot frequency 15–20 Hz is a hypothesis; measure bandwidth, interpolation and latency before freezing. Prediction applies to local locomotion only; correct against authoritative state, interpolate remote players, do not predict irreversible pickups or eliminations as final.

Lifecycle: lobby -> countdown -> active -> results -> lobby/closed. Host can start only eligible lobby, not influence active outcomes. Resume tokens must be random, private and bound to member/room; token rotation or invalidation policy, one live session per identity and takeover fencing. Disconnect means neutral input and simulation continues; a short configurable reconnect grace does not pause stamina, grant immunity or reverse elimination. After expiry mark disconnected and apply documented forfeit; late arrivals wait/spectate. Server restart aborts current in-memory matches explicitly; persistence is deferred.

Validate all client data and legal transitions, cap message size/rate, input queue, rooms, bots and participants; reject stale/replayed sequences, impossible ranges, malformed JSON and client-claimed state. Escape names; no secrets or raw tokens in logs, screenshots or URLs. HTTPS/WSS, origin allowlist, invitation expiry/entropy, identity and access policy reviewed before Keystone exposure. Limit spectator load and backpressure; clean up abandoned rooms and sockets. Test spoofing, host abuse, duplicate sessions, queue flooding, slow clients, disconnection and concurrent joins. Store only necessary operational diagnostics; no hardware fingerprinting.

Qualification includes 2, 4 and 8 participants; bots and real clients; latency/jitter/burst loss emulation and disconnect/reconnect; independent match completion and replay. Record measured tick headroom, snapshot bandwidth and resync counts, not invented capacity.

## As built
Both games on foot use [`arctic-engine/server`](../../../arctic-engine/server/README.md) and protocol 2. Every round and every new line has a number (`era`); keys with another number are ignored, so nothing from before can block steering. Everything that is random and still to come is drawn from a second seed that is never sent.

| Limit | Value |
|---|---|
| Messages of one line, pings included | 60 a second, 120 at once |
| What the server keeps for a client that does not read | 512 KB, then the line is closed |
| Lines and rooms from one address, except the server's own | 40 and 10 |
| A line that never joins | closed after 10 s |
| Keys that wait | at most 16; the queue shrinks bit by bit and never drops a jump |

A proxy on another machine counts as one address; put it on the same machine or raise the limits.

The host can remove someone in the lobby. A start does not wait for people who only watch. After a lost connection the previous token works until the first message on the new line.
