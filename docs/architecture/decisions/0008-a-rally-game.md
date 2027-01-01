# 0008 A rally game, and the engine modules that it needs

**Context.** On 1 January 2027 the owner asked for a name for an Arctic rally game and said "Extend the Artic Engine for a rally game" and "Use WebGPU and Artic Factory for scenery". Until then the engine planned no modules for games that did not exist.

**Decision.** There is a sixth 3D game, in `games/bear-left-rally/`. The engine gets what it needs, and the game is the first to use it.

- New in the engine: [`sim/car.ts`](../../../arctic-engine/sim/car.ts), [`sim/road.ts`](../../../arctic-engine/sim/road.ts) and [`sim/pace-notes.ts`](../../../arctic-engine/sim/pace-notes.ts). They are pure rules, without drawing.
- Moved from Ice Race to the engine, as two games now use it: the grid of heights, and the snowy ground with its tracks.
- The stage, the rules of a run, the look of the car and everything beside the road stay in the game.
- It stands in AF-LANDSCAPE-002 of the Arctic Factory, in development builds only. An ordinary build has the mountains of the engine.
- Its name is **Bear Left Rally**, chosen by the owner on 1 January 2027 from the [screening](../../../games/bear-left-rally/docs/naming.md).

**What still holds.** The engine gets no modules for games that nobody has started.
