# Shared parts of the games on foot
What [Last Bear Standing](../last-bear-standing/README.md) and [Arctic Rescue](../arctic-rescue/README.md) have in common. It is a halfway house: its parts move to the [Arctic Engine](../../arctic-engine/docs/architecture.md), and the folder goes when it is empty ([GM-04](../../docs/programme/statements/GM-04.md)). Put nothing new here that the engine could hold. Not a game and not a package: the games import the files and use their own `node_modules`.

| Folder | What is in it |
|---|---|
| `sim/` | Floes that drift, crack and split; bears that run, jump, swim and climb; routes over the ice; seeded chance. Pure and in fixed steps of 1/60 s |
| `net/` | Protocol, connection, and `Pilot`, which moves the own bear ahead of the server and corrects it |
| `server/` | Rooms with lobby, bots, spectators, resume and results, and the host with its origin check and limits |
| `view/` | Drawing, sound, input, HUD and menu. `client.ts` runs a game that is described as one object |
| `tests/`, `e2e/` | Checks that both games run |

It uses these files of [Ice Race](../ice-race/README.md) without changing them: `server/socket.ts`, `src/net/protocol.ts` and `src/view/{renderer,prepare,picture,film,sky,noise,frozen,ice-shapes,water-waves}.ts`. They bring others along, also some rules of its courses. Each game names the files that its own scenery uses. Whoever changes one of them should run the tests of all three games; the workflow of the games on foot starts for `src/view/`, but not yet for `src/sim/` or for `fur-base.ts` of Arctic Leap.

The coat of the bears uses `game/src/rendering/fur-base.ts` of [Arctic Leap](../arctic-leap/README.md), unchanged, and the types in its `meshopt.d.ts`.

## Landscape of a development build
An ordinary build has scenery made in code by each game. A development build adds the landscape of the Arctic Factory: a glacier bay in Last Bear Standing, a rocky shore under mountains in Arctic Rescue. It is under review and not for release, and the menu says so. `content.ts` takes the folder named in `DEVELOPMENT_CONTENT`, checks every hash, and writes `dist-development/`; [how to make that folder](../../arctic-factory/runtime/README.md#a-landscape-in-a-game). The server and the rules never load it.

The [plan for photographic visuals](docs/photographic-visuals.md) says how native WebGPU and the Arctic Factory change that. Known faults are in the [findings of the review](docs/review-findings.md).

## Rules
The renderer follows the [WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games): WebGPU without being asked, WebGL 2 through the same `WebGPURenderer` when WebGPU is missing or only software, and no fallback at all when `?debug&backend=webgpu` asks for it.

The ice in the picture is made from the shapes the server sends, and the browser check compares the two. Never add ice to the scenery that a bear could take for real.
