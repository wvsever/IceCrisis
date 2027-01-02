# effects

Small things in the air. A game describes its air once, as an [`Air`](air.ts): time, sun, wind, haze, the colour of lit snow and how high the ground is.

- [`snowfall.ts`](snowfall.ts): `Snow`, for falling snow in three depths, grains and streams that the wind drives over the ice, and crystals that glitter on a clear day. Used by Last Bear Standing and Arctic Rescue.
- [`bursts.ts`](bursts.ts): `Bursts`, for splashes, puffs of snow and splinters of ice. A splash is a sheet of water that rises, tears and falls back, with drops thrown from its rim and a little mist: all in one draw, `soft`, which the games on foot lay over the finished scene. Used by the same two games; Last Ice uses the splash.
- [`particles.ts`](particles.ts): clouds of soft points that face the screen, for spray, smoke and lights far away. Moved from Ice Race unchanged; used by it and Arctic Rescue.
- [`breath.ts`](breath.ts): `Breath`, puffs in cold air. Used by the same two games and Ice Race, which passes in the light of its course.
- [`flecks.ts`](flecks.ts): many soft specks in one draw, each drawn out along the way it moves. `ChosenFlecks` is for thousands of which most are out of the picture: on WebGPU each is worked out once and only what shows is drawn.
- [`heights.ts`](heights.ts): `Heights`, a picture of the ground from above, so snow lies on ice and blows out over the water.

Snow that is thrown up, over land that stays where it is. The game describes its land once, as a [`Snowfield`](snowfield.ts). Used by Ice Race:

- [`powder.ts`](powder.ts): `Powder`, for what a source throws up: puffs with their grains, clods, and chips of ice. With `dust` in its `Snowfield` it is dust and stones of that colour instead of snow. Its soft parts are in `air`: give it `reveals` of the last pass and lay `air` over the finished scene (`How.over`), so they cost one sample for each point and not four.
- [`falling-snow.ts`](falling-snow.ts): `FallingSnow`, flakes round the camera that a compute program moves with gusts and with the air that something pushes along, until they lie on the ground. Lamps light them.
- [`swarm.ts`](swarm.ts): `Swarm`, many small things that a compute program moves with drag, wind and the ground. On WebGPU only those that are alive are moved and drawn. This is the one to use for things that have to land somewhere.
- [`puffs.ts`](puffs.ts): soft clouds that are lit from six sides, and the shade they throw.
- [`ground-drift.ts`](ground-drift.ts): veils over the ground, plumes off the crests, crystals in the air.

Arctic Leap has bursts of its own that follow from their age alone (`effects/burst-*.ts`). GM-01 decides which of its kinds move over to `Swarm`.

In `snowfall.ts`, `bursts.ts` and `breath.ts` nothing is stored or sent for each speck in each picture: its place follows from its number and the time. Falling snow and grains are chosen by the graphics card before each picture (`Snow.choose`). On WebGL 2 the same code runs without that, with fewer specks when the game asks for that.

**Still to do:** the colours are finished ones, for a picture that is already on the curve of the film ([decision 0005](../../docs/architecture/decisions/0005-materials-give-light.md)). `particles.ts` reads `NOW` of the sky, which should be passed in (AE-05B).

## PRG-10: GPU particle pool development

The existing `Swarm` is the stateful particle foundation; the analytical effects remain useful for inexpensive weather and breath. Native WebGPU uses the occupied ring range; compatibility uses a smaller pool. Pool capacity is selected before allocation and before emission admission. Invalid or fractional particle counts cannot corrupt the ring; invalid burst positions, velocities, lifetimes and sizes are ignored. An optional seed selects repeatable emission-batch salts; identical seeds, emission batches and frame steps are needed for repeatability, not a promise of bitwise cross-device output. Paused frames retain queued emissions without spawning them. No GPU readback or authoritative simulation dependency is added.

This increment does not implement GPU-generated indirect draw arguments or GPU free-list compaction. Continue by qualifying the existing pool and adding GPU-only active-index/indirect submission through PRG-01; migrate effects that need collision or persistent state only when a second consumer is identified. Keep snow/ice deposition and tracks in the existing surface modules, persistent foam in the water module, weather inputs in the existing air contract and fur wetness in creatures; games pass shared inputs between them. Do not create a second surface or gameplay authority. Matched game captures, actual WebGPU execution and physical GPU timings are still needed.

### PRG-10.02: native active-particle submission (DEV)

`native-particle-draw.ts` borrows native position/age and velocity/life vec4 storage buffers, evaluates lifetime on the admitted GPU, then uses the shared PRG-02 stable compaction and indexed/non-indexed indirect command implementation in `gpu/compute/native-compaction.ts`. Zero and partially occupied pools are supported; the renderer consumes only the ordered active index prefix and GPU-written instance count. No CPU readback is necessary in the workload. The caller must submit simulation before compaction and rendering before the next overwrite; recreate resources on device loss. Raw buffers cannot alias the existing Three-managed Swarm storage. This is a DEV building block and a native browser witness, not an activated gameplay renderer. The existing Swarm and compatibility rendering remain unchanged. Particle lifetime transitions, malformed lifetimes, empty/repopulated pools, stable indices and indirect raster output are checked by the existing Arctic Leap native-compaction fixture; physical timings and live TSL integration are pending.

### PRG-10.03: surface-aware snowfall and spindrift (DEV)

The existing analytical GPU snow renderer now fades falling flakes near the sampled visual surface, anchors drifting grains and bands to the actual sampled surface instead of clipping their heights to approximately one metre, and suppresses wind-driven transport at near-zero wind speed. The local height map returns sea level outside its footprint rather than repeating an edge texel. Its render target and borrowed scene children are restored even when drawing fails. Population controls retain the existing in-range storm density curves and bound instance counts to allocated capacities; zero quality explicitly disables all populations. `Snow.dispose()` releases its own geometry and materials, not shared weather textures. The existing game-owned weather and visual height contracts remain the sources of inputs. This remains an analytical TSL rendering path with no per-particle CPU updates or GPU readbacks; it is not a new volumetric compute simulation. The height field is local, refreshed every third frame, and does not change authoritative collision. Runtime appearance, disposal/recreation, native WebGPU compilation and physical-device costs still require verification. PRG-07 owns atmospheric volume rendering.
