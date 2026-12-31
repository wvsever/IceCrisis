# Architecture and component reuse

Baseline inspected: 70ba77696fcb2d68d2ad3308a19d1d3544cf99a6. Re-evaluate current main before implementing. Inventory below describes reuse candidates, not a claim that reusable APIs are already extracted.

| Source | Candidate reuse | Boundary |
|---|---|---|
| [Shared rooms](../../../arctic-engine/server/room.ts), first in Ice Race, and socket.ts | Node.js/WebSocket rooms, input queues, lobby, reconnection | Extract mode-neutral transport only; no boat/race state |
| [Ice Race protocol](../../ice-race/src/net/protocol.ts) and prediction | Sequence/ack, snapshots, connection handling | Separate versioned cooperative schema |
| [Last Bear Standing plans](../../last-bear-standing/docs/architecture.md) | Pure simulation contracts, ice topology, stamina and multiplayer boundaries | Planning exists; depend only on merged, verified interfaces, coordinate common work |
| [Arctic Leap](../../arctic-leap/README.md) | Bear locomotion, camera, approved models, ocean/ice and renderer patterns | No game-specific state or unapproved assets |
| [Last Ice](../../last-ice/README.md) | Traversal, climbing and contextual interactions | Revalidate for cooperative authoritative rules |
| [Arctic Factory](../../../arctic-factory/README.md) | Shared environment data and asset provenance | No new pipeline fork or promotion authority |

## Boundaries
- src/sim: fixed-step pure TypeScript simulation; player/NPC locomotion, hazards, stamina, assistance and outcomes.
- src/missions: versioned declarative mission definitions, validation and objective graph.
- src/net: protocol validation, local movement prediction, reconciliation and interpolation.
- server: authoritative rooms, WebSocket admission, tick scheduler, mission selection and team results.
- src/view: one WebGPU-first renderer, TSL, camera, assets and effects; read-only snapshots and event streams.
- src/ui: input, lobby, mission objectives, pings, HUD and results.
- tests/e2e: deterministic fixtures, integration, adversarial and browser evidence.

Start with Ice Race's self-hosted Node.js topology and existing TypeScript/Vite conventions; establish separate package and port in ARC-01. No new cloud service, database or external identity system by default. Same-origin HTTPS/WSS behind Keystone/VPN only after security and owner approval; VPN is not a secure context or identity substitute. Shared extraction requires narrow coordinated PRs and regression tests in existing games. Do not copy entire projects or require unmerged Last Bear Standing code. Maintain canonical state/replay independent of renderer and transport.

## Picture and Factory
As built, the shared code is in [`arctic-engine/client`](../../../arctic-engine/client/README.md). For the [photographic picture](../../../docs/programme/photographic-visuals.md) the following is added:

- A development build reads a package with Factory assets, checks every hash and hands geometry, surfaces and light recipes to `arctic-engine/client`. The server and the rules never load it.
- General parts of the Arctic Leap renderer (compute, ocean, fur strands, cloud, snow, temporal passes) move to a shared place in small steps, each with the tests of Arctic Leap. No copies.
- Surfaces of floes are made in the browser from the server's outline and seed, so all players see the same ridges and nothing new is sent.
