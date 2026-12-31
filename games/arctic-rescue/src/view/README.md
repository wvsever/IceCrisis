# Presentation
The WebGPU-first stage, ice, water, snow and bears are shared: [`common/view`](../../../common/README.md). What only this game draws is in `src/main.ts`, and its landscape is here. It reads the state and never decides anything. See the [rendering plan](../../docs/rendering.md).

| File | What is in it |
|---|---|
| `landscape.ts` | Puts all of it together |
| `coast.ts` | The land behind the safe shore: crack, beach, hill, glacier, stones and broken ice, with the ranges of Ice Race behind it |
| `station.ts` | Houses, mast, boats and light of the rescue station, and the ground levelled for them |
| `icebergs.ts` | The few icebergs out at sea |
| `drift.ts` | Slush and broken ice on the water, always clear of ice that holds |

Nothing of this is known to the rules. So no land, stone or iceberg may stand on the shore of the rules or within reach of someone who falls off it; `tests/coast.test.ts` checks that. Shapes and materials come from these files of [Ice Race](../../../ice-race/README.md): `src/view/{mountain,rocks,ice,ice-shapes,frozen,houses,kit,harbour-gear,particles,weathered,noise,film}.ts`.
