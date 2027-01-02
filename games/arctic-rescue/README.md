# Arctic Rescue

**Status: in development, playable first version. No release is planned.** The target is a photographic picture, see the [plan for the visuals](../../docs/programme/photographic-visuals.md).

Two to four polar bears look for stranded cubs, calm them and lead them home over ice that breaks behind them. The ice is the opponent; there is one result for the whole team. A browser game on its own, separate from [Last Bear Standing](../last-bear-standing/README.md), [Ice Race](../ice-race/README.md) and [Last Ice](../last-ice/README.md).

## Run it
With [Node.js](https://nodejs.org) 22.18 or newer:

```sh
cd games/arctic-rescue
npm ci
npm start
```

Open http://localhost:8092, enter a name and open a room. Send the link to others, or play with computer bears. `PORT=9000 npm start` uses another port. Behind a proxy or on another address, `ALLOWED_ORIGINS` lists the pages that may connect. Browsers give WebGPU only to https and localhost; someone on a plain http address gets WebGL 2.

| Command | What it does |
|---|---|
| `npm run dev` | Page and rooms while you change the code |
| `npm test` | Rules, rooms, sockets and architecture |
| `npm run build` | Types and build |
| `npm run build:development`, then `npm run serve:development` | The game in the [landscape under review](../../tools/assets/README.md#landscape-of-a-development-build), `AF-LANDSCAPE-005`; needs `DEVELOPMENT_CONTENT` |
| `npm run test:browser` | Backends, two players, loss of the graphics device, results; needs a build |

## How it plays
W A S D moves, Space jumps and climbs out of the water, Shift walks, holding E calms, guides, helps over wide water and pulls up an exhausted bear. The menu lists all keys; Escape opens it while the game goes on. Follow the calls of the cub, which only say roughly where it is. It follows the bear that calmed it, slowly, and cannot jump far. You hear from which side it calls, and a bear that listens hears less of the wind. A cub that is led whines when it is stuck or freezing and coos when it is warm or home; the screen says the same in words. Shelters give warmth. Someone who does nothing for 45 seconds is played by the computer until the next key. Everyone and the cub have to reach the shore within 15 minutes. When you wait on the ice that the cub was just helped over from, it comes back to you after five seconds. The cub gallops when you are well ahead of it. A computer bear that finds a cub leaves it to you for up to 25 seconds. When you lead a cub that gets no further for some time, or that is getting too cold, a computer bear walks ahead and calls "Safe way"; in a shelter it calls "Regroup here" until the cub is warm.

## Where things are
Rules in `src/sim`, words and drawing of this game in `src/main.ts`, the rest in [`arctic-engine/client`](../../arctic-engine/client/README.md).

The host chooses the mission in the lobby. In **Breaking Ice** two cubs, Nanu and Tika, wait far apart while the ice goes twice as fast: both have to come home, so a team splits up or hurries twice. In **The Lost Cub** there is one. In **Whiteout** a storm blows from the start, the cub calls only every 25 seconds and the cold makes the shelters on the way home matter. Until the cub is seen, a bear that stands still and holds E for two seconds hears where it is, more exactly the nearer it is. Missions are data in `src/missions/mission.ts`. In Whiteout computer bears needed 3:28 to 4:50 in twelve runs and stopped with the cub in a shelter for 17 to 32 seconds; in Breaking Ice 2:58 to 5:01 in 32 runs.

 The cub has a model of its own, `polar-bear-young` of the 3D Factory: a large round head, short muzzle and short legs. It sits while it waits, and walks and runs in short high steps of its own. Computer bears finish in 3:20 to 5:35, less than the 8 to 12 minutes that were planned; how long people take has not been measured.

## Documents
- [Photographic visuals, shared plan](../../docs/programme/photographic-visuals.md)
- [Game design](docs/game-design.md)
- [Mission catalogue and authoring](docs/missions.md)
- [Technical architecture and reuse](docs/architecture.md)
- [Authoritative simulation](docs/simulation.md)
- [Cooperative multiplayer and security](docs/multiplayer.md)
- [WebGPU rendering and assets](docs/rendering.md)
- [Interface, audio and accessibility](docs/interface.md)
- [Verification and acceptance](docs/qualification.md)
- [Roadmap and ownership](docs/roadmap.md)
- [Decision and risk register](docs/decisions.md)
- [Agent instructions](AGENTS.md)
