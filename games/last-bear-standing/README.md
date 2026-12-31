# Last Bear Standing

**Status: in development, playable first version. No release is planned.** The look is still simple; the target is a photographic picture, see the [plan for the visuals](../common/docs/photographic-visuals.md).

Up to eight polar bears run, jump and swim between floes that drift, shrink and break. The last one left wins; when the last ones go in the same tick it is a draw. No weapons, no pushing. A browser game on its own, separate from [Ice Race](../ice-race/README.md), [Last Ice](../last-ice/README.md) and [Arctic Rescue](../arctic-rescue/README.md).

## Run it
With [Node.js](https://nodejs.org) 22.18 or newer:

```sh
cd games/last-bear-standing
npm ci
npm start
```

Open http://localhost:8091, enter a name and open a room. Send the link to others, or play with computer bears. `PORT=9000 npm start` uses another port. Behind a proxy or on another address, `ALLOWED_ORIGINS` lists the pages that may connect. Browsers give WebGPU only to https and localhost; someone on a plain http address gets WebGL 2.

| Command | What it does |
|---|---|
| `npm run dev` | Page and rooms while you change the code |
| `npm test` | Rules, rooms, sockets and architecture |
| `npm run build` | Types and build |
| `npm run test:browser` | Backends, two players, loss of the graphics device, results; needs a build |

## How it plays
W A S D moves, Space jumps and climbs out of the water, Shift walks, mouse or arrows look around, C looks ahead, M turns the sound off. Ice that is going to break shows dark cracks first. Swimming takes strength and so does every jump; standing gives it back, but less and less as the match goes on. Fish give strength. After five minutes it is over.

## Where things are
Rules in `src/sim`, words and drawing of this game in `src/main.ts`, the rest in [`games/common`](../common/README.md).

Seen in 20 matches of eight computer bears: 4:38 to 4:50 long, five draws. Computer bears are cautious, so most go only when the last ice does. Matches between people have not been measured.

## Documents
- [Photographic visuals, shared plan](../common/docs/photographic-visuals.md)
- [Game design](docs/game-design.md)
- [Technical architecture and reuse](docs/architecture.md)
- [Authoritative simulation and balancing](docs/simulation.md)
- [Multiplayer protocol and security](docs/multiplayer.md)
- [Rendering and asset strategy](docs/rendering.md)
- [Interface, audio and accessibility](docs/interface.md)
- [Verification and acceptance](docs/qualification.md)
- [Roadmap, ownership and dependencies](docs/roadmap.md)
- [Decision and risk register](docs/decisions.md)
- [Agent instructions](AGENTS.md)
