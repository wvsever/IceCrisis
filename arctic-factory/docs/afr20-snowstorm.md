# AFR-20 — Iteration 8: controlled snowstorm atmosphere

DEV, 2 January 2027. Parent `e0791c3b23acff32a4078866070655dfc01e39c8`. [AFR-20 overview](afr20-atmosphere.md). PR #1546 is merged.

The shared Arctic Engine weather model closes the sky, reduces direct sunlight and visibility as a storm grows (see [state.ts](../../arctic-engine/sky/state.ts)). The Factory uses fixed authored physical-unit lighting profiles, not the games' relative exposure and visibility controls. Add two fixed fjord benchmarks using the existing overcast sky, zero direct solar energy, identical exposure, and the shared height-dependent air integral. This is the atmospheric component of snowstorms, not a meteorological simulation.

| Case | Extinction at datum (m^-1) | Scale height (m) | Distance at 5% transmission along a horizontal sea-level ray (m) |
| --- | ---: | ---: | ---: |
| snowstorm | 0.003 | 700 | 999 |
| snowstorm-whiteout | 0.01 | 700 | 300 |

These are authored estimates from Beer–Lambert transmission exp(-extinction * distance), not observations or measured visibility. Higher viewpoints have less extinction. Treat whiteout as a dense storm benchmark, not a guarantee of meteorological whiteout. Both cases use neutral extinction for large snow particles in WebGPU, matching the scalar extinction convention already used by Cycles, while preserving the previous RGB coefficients for every other weather profile. The profile weather slug selects the approximation; existing exposure and sky recipes are not changed. Sky in-scatter, terrain shadows and reflected light remain approximations.

## Review and next integration

Use the existing capture workflow with the same verified package, camera and renderer, for example:

```sh
xvfb-run -a node capture.mjs --package "$PACKAGE" --out /tmp/afr20-storm --cases fjord-waterline:neutral-overcast,fjord-waterline:snowstorm,fjord-waterline:snowstorm-whiteout,fjord-overview:snowstorm-whiteout --size 1920x1080
```

Compare visibility, horizon contrast, cloud continuity, silhouette fading and exposure against credited original photographs. Keep both CPU Cycles and actual software WebGPU receipts separately identified. No screenshot has been produced here, no new REF request after the prior daily quota rejection, no change to the REF allowlist.

The shared [Snow](../../arctic-engine/effects/snowfall.ts) already provides deterministic airborne flakes, saltating grains and blowing streams with bounded population controls. Next wire that existing implementation into Factory using the terrain height bake, fixed time, wind and appropriate exposure/haze inputs; do not create an alternate particle renderer. No visible airborne snow, terrain accumulation, wind interaction, true volumetric transport, performance or photographic qualification is delivered in this iteration. No game simulation change.

Validation: parsed the candidate layout and checked its two added profiles; two isolated Node tests of the exact new helper and test source passed (Git blobs verified), covering neutral transmission and legacy coefficient preservation. Added producer regression for diffuse lighting and visibility ordering; full repository tests, shader compilation, browser and Cycles rendering have not run here.
