# sim
Building blocks for rules on ice. Pure, in fixed steps of 1/60 s, the same on the server and in the browser.

| File | What it is |
|---|---|
| `floes.ts` | Convex pieces of ice that drift, crack and split; pack ice from seeds; gaps between pieces; packing for the line |
| `walker.ts` | Someone on foot who runs, jumps, swims and climbs on moving ice; the keys of a tick as one number |
| `sea.ts` | The waves of an open sea, from the time alone; used by the rules, the server and the water of Ice Race |
| `travel.ts` | Routes over the ice, and the keys that follow them |
| `ground.ts` | Heights of land on a grid, smooth between its points, with the slope; a square is only worked out when somebody asks for it |
| `road.ts` | A road through points: a place along and beside it, its bends, and the nearest place on it |
| `pace-notes.ts` | The notes of a co-driver, read from the road: bends from hairpin to 6, long, tightens, opens, crests and jumps |
| `car.ts` | A car with four driven wheels on packed snow, ice, loose and deep snow: springs, load on each wheel, slides, handbrake, gears, jumps. Its steering helps whoever has only keys: no more lock than the tyres can use, and it meets a slide early. `PICKUP` is heavier, and holds a donut as long as its driver steers on |
| `solid.ts` | What stands still, and a car that hits it: it stops and turns, or the thing falls over and costs some speed |

`ground.ts` comes from the snow courses of Ice Race, which use it. `road.ts`, `pace-notes.ts` and `car.ts` are new, for [Bear Left Rally](../../games/bear-left-rally/README.md). The others but `sea.ts` came unchanged from `games/common/sim/`, where Last Bear Standing and Arctic Rescue use them. What counts as a win, who is out and what stamina does stays in the games.

Known limits: the car rolls over to the side but not over its nose, and it does not touch other cars; what stands in a place is a list of the game. The numbers of a grown bear (`ADULT`, `LEAP`) and the words of the comments still speak of bears. `travel.ts` keeps the neighbours of a list of ice in a `WeakMap`; it is only a memory of what the list itself says.
