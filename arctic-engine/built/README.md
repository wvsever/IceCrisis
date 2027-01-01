# built

What people built on an Arctic shore, made in code. Used by Ice Race and Arctic Rescue..

- [`weathered.ts`](weathered.ts): surfaces worn by weather, from painted boards to concrete, and the marks on a part that they need.
- [`kit.ts`](kit.ts): parts such as boxes, rods, ropes and letters, sorted by what they are made of, and `Yard`, which draws them in few calls.
- [`houses.ts`](houses.ts): wooden houses, a church and boathouses.
- [`gear.ts`](gear.ts): `SHORE`, what stands around houses: a mast, a rack for fish, a skiff, crates, a flag and a snowmobile. Quays, jetties and ships stay in Ice Race, the only game that has them.

**Still to do:** `kit.ts` keeps its materials for the first noise picture it gets. Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).

## PRG-12: architectural surface weather (DEV)

The existing weathered TSL material now accepts independent wetness and frost cover
in [weathered.ts](weathered.ts). Dry defaults retain the previous material look;
`setSurfaceWeather(material, { wetness, frost })` changes the per-material values
without rebuilding nodes or allocating textures. Existing noise and orientation
drive localized film/frost, with snow taking precedence. This is a visual approximation,
not a thermodynamic simulation or physical water layer. Roofs use a small illustrative
DEV amount in the existing house material; it is not a calibrated climate recipe.
No gameplay or collision state changes. WebGL 2 uses the same TSL arithmetic where
the existing material is supported.

Arctic Factory remains the producer of structure models, texture sets, and surface
recipes. Its runtime already implements indexed surface arrays, PBR map packing,
window parallax and weathering; do not generate another catalogue or texture set here.
Moving its runtime structure material into this module requires a real second
consumer and preserving the existing loader and revision contracts. Coordinate
indirect lighting with PRG-03, reflection/shadows with PRG-04, visibility with
PRG-02 and asset residency with PRG-11 through caller-owned inputs, not imports
between scene modules.

Still open: Factory texture-array material integration for games, consistent
window/interior optics and lighting, decals, icicle geometry, interior visibility,
ship-specific optical detail and actual matched native-WebGPU photographs.
The source changes and unit tests in this increment are not photographic evidence.
