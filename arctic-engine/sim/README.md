# sim
Building blocks for rules on ice. Pure, in fixed steps of 1/60 s, the same on the server and in the browser.

| File | What it is |
|---|---|
| `floes.ts` | Convex pieces of ice that drift, crack and split; pack ice from seeds; gaps between pieces; packing for the line |
| `walker.ts` | Someone on foot who runs, jumps, swims and climbs on moving ice; the keys of a tick as one number |
| `sea.ts` | The waves of an open sea, from the time alone; used by the rules, the server and the water of Ice Race |
| `travel.ts` | Routes over the ice, and the keys that follow them |

All but `sea.ts` came unchanged from `games/common/sim/`, where Last Bear Standing and Arctic Rescue use them. What counts as a win, who is out and what stamina does stays in the games.

Known limits: the numbers of a grown bear (`ADULT`, `LEAP`) and the words of the comments still speak of bears. `travel.ts` keeps the neighbours of a list of ice in a `WeakMap`; it is only a memory of what the list itself says.
