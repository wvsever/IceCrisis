# Cooperative multiplayer, protocol and security

Private invite rooms; 2–4 participants including optional bots, solo practice via bots. Node.js authoritative server reference: Ice Race. Coordinate neutral room/protocol extraction with LBS-01/05 only when available. Do not depend on unmerged LBS implementation.

Proposed client messages: join/resume, ready, host mission selection/start, bounded sequenced movement inputs, contextual interact/assist/guide transfer, rate-limited ping, rematch. Server messages: welcome/private resume token, roster/lobby, briefing/countdown, versioned snapshot with tick/ack/topology revision, authoritative mission/assist events with stable IDs, result/abort, refusal. Specify runtime schema, caps, version negotiation, periodic full snapshots and resync. Start with 15–20 Hz snapshots as measurement hypothesis; interpolate peers and NPCs, predict local movement only. Never predict objective completion, resource transfer, NPC ownership or extraction as final.

Lifecycle: lobby -> briefing/countdown -> active -> team result -> lobby/closed. Host can select only validated server missions and start eligible lobby; cannot award success or alter hazards during play. Disconnect neutralizes input without pausing exposure or hazards. Short configurable grace; no duplicated guide ownership on reconnect, single live session fenced by token, stale socket ignored. If grace expires, server applies documented bot/withdrawal policy and releases reservations; never strand the mission solely due to a disappeared guide. Late entrants wait/spectate; no unauthorized active spawn. Server restart explicitly aborts in-memory sessions.

Validate message size/rate, sequence ranges, interaction prerequisites, host authority and legal phase; cap rooms, queues, bots and spectators. Tokens private, random, scoped, rotated or invalidated; no raw tokens in logs or URLs. Escape names; no arbitrary text chat in MVP, use predefined pings. Require HTTPS/WSS, origin allowlist, invitation expiry/entropy, bounded backpressure, session cleanup and reviewed access before deployment. No client-authoritative NPC state, positions, resources or results. Test replay/spoof, flood, malformed data, concurrent joins, disconnect mid-assist, duplicate requests and stale topology.

Qualification: 2 and 4 participants; mixed bots/clients, latency/jitter and stalled connection emulation, reconnect during escort, simultaneous interaction, extraction, rematch and abort. Record measured tick latency, bandwidth, queue and resync statistics, no invented server capacity.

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
A person who does nothing for 45 s is played by the computer until the next key.
