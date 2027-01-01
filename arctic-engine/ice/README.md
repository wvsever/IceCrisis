# ice

Used by Ice Race, Last Bear Standing and Arctic Rescue.

- [`ice.ts`](ice.ts): `iceMaterial`, for ice, snow and rock by their place in the world. For rock the game passes a surface from [`land/`](../land/README.md) in. Loose ice gets the waves that lift it in `floats`.
- [`frozen.ts`](frozen.ts): the surface of ice and snow.
- [`ice-shapes.ts`](ice-shapes.ts): plates, pancakes, chunks and remnants.

Floes that hold somebody up, for Last Bear Standing and Arctic Rescue. Moved from `games/common/view/`:

- [`floes.ts`](floes.ts): `IceView` draws exactly the ice of the rules in [`sim/floes.ts`](../sim/floes.ts), lets it crack and split, and lets go of it. The game passes in the height of its sea.
- [`floe-shape.ts`](floe-shape.ts): a floe from any convex outline, in three levels of detail, with crushed ice along the rim. Nothing lies outside the outline.
- [`floe-surface.ts`](floe-surface.ts), [`floe-pictures.ts`](floe-pictures.ts): snow packed by the wind, bare ice, layers in the sides, and cracks that open.
- [`hummock.ts`](hummock.ts): heaps of pressed-up ice that nobody walks through, made of irregular broken lumps.
- [`prints.ts`](prints.ts): `Prints`, for paws in the snow that stay with their floe and fill in, and the shade under a paw or a body. The game says where a paw came down.
- [`relief-prints.ts`](relief-prints.ts): `ReliefPrints`, for prints that really go into the snow: a map of slopes and heights for each floe, worked out on the graphics card. The surface of the floe reads the map. Needs WebGPU. Used by Arctic Leap, whose floes are at most 6.4 m wide.

Which prints to take: `Prints` for many bears on large ice and wherever WebGL 2 has to work, `ReliefPrints` where the eye is close to small floes, and `Tracks` in [`land/`](../land/README.md) for skis, runners and belts on land.

**Still to do:** imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).

## PRG-06 optical development slice

The existing sea-ice and glacier surfaces share the linear RGB ice transmission approximation in `tsl/optics.ts`. Red is absorbed faster than green and blue; a neutral inclusion extinction reduces the transmitted lobe. The relative geometry masks estimate optical path length, rather than representing measured thickness. The next slice replaces the emissive approximation with the Three.js direct-light thickness lobe (see `ice-scattering.ts`), reusing the existing optical attenuation. Ice and glaciers use `MeshSSSNodeMaterial` with IOR 1.31; opaque rock still uses `MeshStandardNodeMaterial`. The exposed-ice masks remain in control, and no ambient thickness term is added. This is a local, light-responsive approximation, not volumetric transport; actual shadow response, shader compatibility and photographic appearance require rendered verification. Open cracks and exposed ground suppress that lobe. No geometry, water height, warning progression or collision contract changes. The same TSL functions are intended for both renderer backends.

References for visual comparison (not copied into assets): [WHOI Greenland blue iceberg photograph](https://www.whoi.edu/ocean-learning-hub/ocean-facts/why-is-glacier-ice-blue/), [NSIDC glaciers](https://nsidc.org/learn/parts-cryosphere/glaciers), [NSIDC snow optics](https://nsidc.org/learn/parts-cryosphere/snow/science-snow), [Warren and Brandt optical constants](https://doi.org/10.1029/2007JD009744). RGB coefficients and inclusion/path proxies are initial development values, not calibrated field measurements. Compare thin and thick ice, snow coverage, wet edges, and active warning cracks in direct sun, overcast and polar night. Factory textures, resolved internal brine channels, snow accumulation and real-device visual qualification remain follow-up work.

### Snow surface response (PRG-06.03)

Both frozen terrain and gameplay floes now use `tsl/snow.ts`: relative powder/crust compaction and liquid wetness control linear albedo and perceptual roughness. Sparse surface-anchored crystal cells narrow the existing specular lobe instead of brightening base colour. Pixel footprint and distance suppress unresolved sparkle; existing normals, sastrugi, crack geometry and wet warning masks remain. Exposed rock keeps its previous snow-independent response. The coefficients are initial DEV approximations; no measured density, grain-size distribution, full snow multiple scattering or accumulation simulation is implied. Both backends use the same TSL. Rendered comparison and physical GPU cost remain to be checked.
