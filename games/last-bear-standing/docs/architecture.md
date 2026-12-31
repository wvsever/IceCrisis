# Architecture and component reuse

Baseline: 9589bbab3cea5fd9d438529b570bec822a3bdde6. Inspect latest main before extracting anything; the following is a reuse inventory, not evidence that APIs are already shared.

| Existing source | Reuse candidate | Boundary |
|---|---|---|
| [Shared rooms](../../../arctic-engine/server/room.ts), first in Ice Race, and server/socket.ts | Lobby, ready, host, reconnection, bounded queues, server ticks, transport | Extract only mode-neutral interfaces; do not import boat race state |
| [Ice Race protocol](../../ice-race/src/net/protocol.ts), connection.ts, pilot.ts | WebSocket flow, sequence/ack, client prediction patterns | Versioned survival schema; do not expose tokens or trust inputs |
| Ice Race src/sim/calving.ts and fish.ts | Fracture events and collectible patterns | Revalidate geometry, stamina and timing for walking bears |
| Ice Race src/view/renderer.ts and e2e/backend.mjs | Backend admission, recovery, actual-backend diagnostics | Use one renderer lifecycle; no duplicated legacy shaders |
| [Arctic Leap game](../../arctic-leap/game/) | Bear locomotion, jump/swim/camera, ice and ocean components | Inspect pure simulation interfaces; no direct import of game-specific state |
| [Arctic Factory](../../../arctic-factory/README.md) and [approved model register](../../arctic-leap/docs/owner-approved-models.md) | Shared environment pipeline, approved models | Read exact authorized revisions; no candidate promotion or copied binaries |

## Proposed layout and contracts
- src/sim: fixed-step pure TypeScript world, collision, seeded generator, stamina, pickups, elimination, bots; browser/Node compatible.
- src/net: protocol types, runtime validation, prediction/interpolation, reconciliation.
- server: Node.js authoritative rooms, WebSocket admission, tick scheduler, results and reconnect. Start by matching Ice Race's self-hosted topology; no new cloud account, service or database.
- src/view: WebGPURenderer, TSL, camera, approved model adapter, environmental VFX; accepts read-only snapshots and event streams.
- src/ui: lobby, HUD, spectator, results and input mapping.
- tests and e2e: unit, integration, deterministic replay, security, browser and screenshot tests.

Server owns match seed, tick, immutable ruleset version, participant identity, input validation, collision, floe topology, stamina and results. Clients send intent only. Rendering uses interpolated state; never feeds authoritative logic. Pure simulation can be run by CI and replay without a browser. Use an explicit composition root and no circular imports. Transport and rendering changes must not affect simulation digest. A common extraction, if justified, requires separate coordinated PRs and existing Ice Race/Arctic Leap regression tests.

Target runtime/tooling: align with current Ice Race Node/TypeScript/Vite conventions and pinned Three.js compatibility after inventory. Separate game entry and port; HTTPS/WSS behind Keystone/VPN only after deployment review. Do not assume VPN confers authentication or secure context.

## Picture and Factory
As built, the shared code is in [`arctic-engine/client`](../../../arctic-engine/client/README.md). For the [photographic picture](../../../docs/programme/photographic-visuals.md) the following is added:

- A development build reads a package with Factory assets, checks every hash and hands geometry, surfaces and light recipes to `arctic-engine/client`. The server and the rules never load it.
- General parts of the Arctic Leap renderer (compute, ocean, fur strands, cloud, snow, temporal passes) move to a shared place in small steps, each with the tests of Arctic Leap. No copies.
- Surfaces of floes are made in the browser from the server's outline and seed, so all players see the same ridges and nothing new is sent.
