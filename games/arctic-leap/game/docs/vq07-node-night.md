# VQ-07 — node night sky increment

Baseline: `4b3c6e8dd8da89962bb67c5061f8a800915b59cb`. PR #414 is merged. This increment adds a native TSL celestial term to the shared node dome: sparse direction-anchored stars and 1–3 emissive aurora sheets, attenuated by the existing cloud transmission. The PMREM dome uses one broad static sheet and omits the stars. Daylight does not instantiate the night graph. The existing analytic ocean caller is unchanged; explicit time and strength nodes are optional inputs to the dome, not an implicit clock.

This is a bounded visual approximation rather than a volumetric ray march. No scene lifecycle changes: GPU-01 #401 owns that integration; its game-time uniform must be supplied to the node dome for animated gameplay. No new passes, external assets or textures. No claim of legacy visual parity or complete integrated WebGPU night support.

The software graphics fixture requests each actual backend, captures sky-only readbacks, checks positive and negative visibility controls, time variation, repeated-state pixel equality, shader errors, and reports CPU submission time separately from unmeasured GPU timing. Unit tests cover quality bounds and ownership. Exact-head results and actual physical-device costs are pending. Full matched environment captures, cloud/weather profiles, twilight and storm qualification remain open. VQ-03 #436 owns the golden-hour profile; GPU-06 #406 owns its daylight fixture.

## WG-04 — the whole night scene (#506)

The node scene now draws the night of the WebGL game rather than the colours of the day under a dark sky.

- Northern lights: `aurora-node.ts` carries the law of `aurora.ts`, with the same steps per graphics level and the same noise, so both renderers show the same curtains in the same place. It replaces the 1–3 sheets described above. The light on the ice takes the fewest steps and no stars.
- Sea: `NodeOcean` dims its own colours, gives back less light from its depth, narrows the path of the moon around the bear and reflects the curtains. Their time comes from `NodeEnvironment`, which stops it for players who asked for less motion. Colours of the water stand once, in `ocean-palette.ts`, for both renderers.
- Foam, paw prints, drops and falling snow are unlit and are dimmed by the profile.
- Fish: `moonlitFishNodes` lets them shine against water and darkens them before snow. By day the node path does not attenuate fish under water; the difference is not visible, see [the playable night](wg04-playable-night.md).
- Marks: WebGPU shows them through the film of the scene. `markShare` takes the longer exposure of the night out again, otherwise a safe, a doubtful and a wet landing all come out nearly white.

`gpu-ci/live-scene.spec.mjs` draws the real scene at one moment with the WebGL game and with the node materials and compares both pictures, at low, medium and high quality; a second test goes through all four lights in fresh sessions and back. In the WebGL 2 lane the node scene runs on Three's own WebGL backend. This does not admit the night to players on WebGPU: `game.ts` still does that. A light can only be chosen before a game starts, so there is no change of light during one. Software pictures say nothing about speed on real graphics cards.
