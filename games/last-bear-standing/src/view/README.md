# View
What only this game draws. The WebGPU-first stage, ice, water, snow and bears are shared: [`arctic-engine/client`](../../../../arctic-engine/client/README.md). These files are what lies around the arena. They read nothing of the match and decide nothing. See the [rendering plan](../../docs/rendering.md).

| File | What is in it |
|---|---|
| `scenery.ts` | `furnish`: puts the parts below in the scenery of the stage |
| `air.ts` | Where the sun stands, and the air that far things fade into, on a clear day and in a storm |
| `land.ts` | The mountains of Ice Race, turned to this sun and drawn out into near and far ranges, with a material of their own, and the glacier |
| `bergs.ts` | Icebergs of five kinds, each made for its own place |
| `drift.ts` | Brash, growlers and pans, from 100 metres on |

Everything is made in code while the game loads and is the same each time. Nothing here is ice of the rules: a bear gets no further than some 40 metres past the edge of the arena at 43, so nothing may stand or drift within 95 metres of the middle. `tests/scenery.test.ts` checks that. It never moves, casts no shadows and is not in the shadow map.
