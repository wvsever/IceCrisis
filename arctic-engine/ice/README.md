# ice

Used by Ice Race, Last Bear Standing and Arctic Rescue.

- [`ice.ts`](ice.ts): `iceMaterial`, for ice, snow and rock by their place in the world. For rock the game passes a surface from [`land/`](../land/README.md) in. Loose ice gets the waves that lift it in `floats`.
- [`frozen.ts`](frozen.ts): the surface of ice and snow.
- [`ice-shapes.ts`](ice-shapes.ts): plates, pancakes, chunks and remnants.

Floes that hold somebody up, for Last Bear Standing and Arctic Rescue. Moved from `games/common/view/`:

- [`floes.ts`](floes.ts): `IceView` draws exactly the ice of the rules in [`sim/floes.ts`](../sim/floes.ts), lets it crack and split, and lets go of it. The game passes in the height of its sea.
- [`floe-shape.ts`](floe-shape.ts): a floe from any convex outline, in three levels of detail. Nothing lies outside the outline.
- [`floe-surface.ts`](floe-surface.ts), [`floe-pictures.ts`](floe-pictures.ts): snow packed by the wind, bare ice, layers in the sides, and cracks that open.
- [`hummock.ts`](hummock.ts): heaps of pressed-up ice that nobody walks through.
- [`prints.ts`](prints.ts): `Prints`, for paws in the snow that stay with their floe and fill in, and the shade under a paw or a body. The game says where a paw came down.
- [`relief-prints.ts`](relief-prints.ts): `ReliefPrints`, for prints that really go into the snow: a map of slopes and heights for each floe, worked out on the graphics card. The surface of the floe reads the map. Needs WebGPU. Used by Arctic Leap, whose floes are at most 6.4 m wide.

Which prints to take: `Prints` for many bears on large ice and wherever WebGL 2 has to work, `ReliefPrints` where the eye is close to small floes, and `Tracks` in [`land/`](../land/README.md) for skis, runners and belts on land.

**Still to do:** imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).
