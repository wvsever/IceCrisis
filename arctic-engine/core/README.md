# core
Small things that rules need, without a browser, a clock or Three.js.

| File | What it is | Came from |
|---|---|---|
| `random.ts` | Chance from a seed (mulberry32) and `digest`, the fingerprint of a state | `games/common/sim/random.ts`, unchanged |
| `steps.ts` | `Steps`: uneven time into even steps, with a cap on catching up | The clock of the rooms in `games/common/server/host.ts` |
| `angles.ts` | `turn`: an angle the short way round | The same line in the walker and the prediction |
| `distance.ts` | `distances`: how far every point of a grid is from the nearest marked one, such as water from the shore | Bear Left Rally |
| `rolling.ts` | `rolling`: smooth hills of chance over a plane, the same for the same place and seed; `smooth`: 0 to 1 without a corner | The snow courses of Ice Race |
| `scatter.ts` | `hash` and `value`: chance that hangs on a place, made with sines. For scenery only, because sines differ a little between computers | `ice/ice-shapes.ts` and three copies in Ice Race |

The row of numbers that a seed gives may not change: every match, map and replay hangs on it. A test holds it.

`smooth` in `rolling.ts` replaced fifteen copies in the engine and Ice Race. Arctic Leap and Last Ice still have small helpers of their own.
