# Last Bear Standing

**Status: in development, playable first version. No release is planned.** The target is a photographic picture, see the [plan for the visuals](../../docs/programme/photographic-visuals.md).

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
| `npm run build:development`, then `npm run serve:development` | The game in the [landscape under review](../../tools/assets/README.md#landscape-of-a-development-build), `AF-LANDSCAPE-004`; needs `DEVELOPMENT_CONTENT` |
| `npm run test:browser` | Backends, two players, loss of the graphics device, results; needs a build |

## How it plays
W A S D moves, Space jumps and climbs out of the water, Shift walks, mouse or arrows look around, C looks ahead, M turns the sound off. Escape opens a menu while the game goes on. Ice that is going to break shows dark cracks first. Swimming takes strength and so does every jump; standing gives it back, but less and less, and after two minutes the cold takes strength on the ice too. Fish give strength, so late in a match they decide who lasts. After five minutes it is over. Once every player is out, the host can go straight to the results with Enter (Y on a gamepad); the computer bears then play the rest at once.

## Where things are
Rules in `src/sim`, words and drawing of this game in `src/main.ts`, the rest in [`arctic-engine/client`](../../arctic-engine/client/README.md).

Seen in 72 matches of eight computer bears: 3:07 to 4:30 long, the first one out after about 2:20, half of them by about 3:55, four draws. Matches between people have not been measured.

## Documents
- [Photographic visuals, shared plan](../../docs/programme/photographic-visuals.md)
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
