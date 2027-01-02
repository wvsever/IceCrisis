# Repository architecture

IceCrisis is a platform for Arctic games: several independent games, one shared engine, two asset factories and one way to run work remotely. This folder says how the parts fit together. It describes the target and says plainly what exists today; the [programme](../programme/README.md) says who does what to get there.

| Document | Question it answers |
|---|---|
| This page | Which parts are there, who may depend on whom, which document wins |
| [Arctic Engine](../../arctic-engine/docs/architecture.md) | Which shared modules there will be and where their code comes from |
| [3D Factory extraction](../../3d-factory/docs/extraction-plan.md) | How the factory leaves Arctic Leap without breaking assets |
| [Factory responsibilities](factories.md) | What each factory makes, and the contract between factories, engine and games |
| [Remote Execution Factory integration](remote-execution.md) | How games and factories use remote runs |
| [Lifecycle integration](lifecycle.md) | How DEV, TST and PRD apply to each kind of component |
| [Migration roadmap](migration.md) | In which order code moves, and when old code may go |
| [CI and regression](ci-and-regression.md) | What runs when, and how a move is proven harmless |
| [Decisions](decisions/README.md) | What was decided and why |

## The parts

| Folder | Role | Today |
|---|---|---|
| `arctic-engine/` | Shared runtime modules in TypeScript on Three.js, native WebGPU and TSL | Implemented and used by all seven games; see the [engine README](../../arctic-engine/README.md) |
| `3d-factory/` | Characters, animals, props, their rigs, clips, fur and materials, made with Blender | In use. Revisions and evidence of the bear stay in `games/arctic-leap/` |
| `arctic-factory/` | Land, ice, sea ice, shore, structures, their materials, light recipes and scenes | Exists, DEV only |
| `remote-factory/` | Requests, runs, receipts and evidence through GitHub Actions | Three routes: Frost in Arctic Leap, views of an Arctic Factory landscape, and the fixed views of the original five games and the pickup of Charge Rage (Bear Left Rally is not yet allowlisted) |
| `games/` | Seven 3D games. Rules, levels, networking semantics, art direction | Exists. |
| `docs/` | Architecture, programme, decisions, and guides for the 2D artwork | Exists |
| `assets/`, `candidates/`, `references/`, `validation/`, `tools/`, the manifests | Ice Crisis 2.3, the 2D artwork | Exists and **does not change** in this programme |

The 2D artwork keeps its place at the root: its tools, manifests, checksums and workflows name those paths, and moving them would gain nothing.

## Who may depend on whom

```text
games/<game>  ──►  arctic-engine  ──►  three
     │                   ▲
     │ data only         │ reads the same data formats, never factory code
     ▼                   │
asset packages  ◄──  3d-factory, arctic-factory

remote-factory  ──►  runs workflows of games and factories through adapters
```

1. A game imports from itself and from `arctic-engine/`. **It never imports from another game.**
2. The engine imports from itself and from `three`. It knows no game, no factory and no asset by name.
3. Factories import neither games nor the engine's source. What a factory needs to show its own work is a preview, and that preview may use the engine as a consumer, just as a game does.
4. A factory hands over **data**: files with an ID, a revision and hashes. Not code.
5. `remote-factory/` knows games and factories only through its adapters.
6. Rules, physics and networking never depend on drawing. They run in Node without a browser.

The historical [INT-01 report](../programme/reports/INT-01.md), covering the original five games, records no cross-game source imports or engine imports from a game or factory after the refactoring. The [boundary tests](../../arctic-engine/tests/boundaries.test.ts) enforce these rules; the lists of exceptions in [`known.ts`](../../arctic-engine/tests/known.ts) are empty. The [inventory](../programme/inventory.md) records the starting point and is not the current dependency graph.

## What was checked in the proposed structure

The six folders fit the repository. Four points needed a choice:

- **Shared code lives in the engine, not in `games/`.** `games/common/` is gone since GM-04.
- **`arctic-factory/runtime/` is a preview, not a third engine.** It stays where it is as the factory's own viewer. Parts that games need go to the engine, once.
- **The code of `3d-factory/` moves; frozen asset records do not.** Stage records name exact commits and paths. Those remain valid only if nobody rewrites them.
- **No npm workspace at the root.** See [decision 0002](decisions/0002-engine-as-source-modules.md).

## Which document wins

1. The owner's latest direction.
2. The root [AGENTS.md](../../AGENTS.md): policy for everyone.
3. This folder: structure and boundaries.
4. The `AGENTS.md` of the folder you work in: local rules, never against 1 to 3.
5. Specifications inside a part, such as the [rendering strategy](../../games/arctic-leap/docs/rendering-strategy.md).
6. Reports and registers about a moment in the past. They are evidence, not instructions.

If two documents disagree, follow the higher one and fix the lower one in the same pull request.

## Room for other games

A rally, a settlement, a city or a trading game should need new modules, not a new foundation. That follows from four rules, not from code written in advance:

- Rules are pure functions over a state in fixed steps, with no assumption that the player is a bear or that there is one player.
- Land, water, light and weather take their place, size and time as input. Nothing in them assumes an arena or a race course.
- Objects are drawn in numbers from data, so a town is a longer list, not another renderer.
- A game assembles its modules itself. There is no central `Game` class to grow out of.

The rally now exists as [Bear Left Rally](../../games/bear-left-rally/README.md), by [direction of the owner](decisions/0008-a-rally-game.md). It held: the car, the road and its notes are new modules, the snowy ground came from Ice Race, and light, sky, powder, picture and landscape were used as they were. [Charge Rage](../../games/charge-rage/README.md) came next, by [direction of the owner](decisions/0009-charge-rage-and-vehicles.md). The other games are not part of this programme, and no module is written for them.
