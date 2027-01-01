# 0009 Charge Rage is a game, and the 3D Factory makes vehicles

**Context.** `games/charge-rage/` held a plan. On 1 January 2027 the owner asked to implement it, with the car park and the head office from the Arctic Factory, and to improve both factories and the engine for it. Later the same day the owner asked for a garage in the cellar, a drive that turns, a polar bear that drives an open pickup, and a polar bear that cooks on the terrace.

**Decision.** There is a seventh 3D game, in `games/charge-rage/`.

- **Arctic Factory:** the office, car park, chargers, fence, hedges, lamps and trees are AF-LANDMARK-001, and AF-LANDSCAPE-006 puts them on the fjord. Development builds show them. An ordinary build has plain shapes in the same places, because the release guard refuses Factory content.
- **3D Factory:** it now also makes vehicles that somebody drives. The first is `arctic-pickup`, from `producer/vehicle.py`.
- **Engine:** hitting things that stand still (`sim/solid.ts`) and the steering wheel for keys (`input/wheel.ts`) came from Bear Left Rally, and the scarf (`creatures/scarf.ts`) from Ice Race. A car can now be made for going round in circles (`drift` in `sim/car.ts`), and an animal can hold something (`creatures/reach.ts`).
- The yard, the rules of a donut, the score and what the bears do stay in the game.

**What still holds.** The title is provisional and has not been screened. Nothing is released.
