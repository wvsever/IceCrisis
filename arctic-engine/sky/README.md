# sky

Used by Ice Race, Last Bear Standing and Arctic Rescue.

- [`state.ts`](state.ts): the light of a moment as plain data (`LightState`). `blend` gives the light between two of them, `facing` turns one to the side where the sun of a game stands, and `under` lays `Weather` over any of them: `stormy(0…1)` or `CLOUDED`.
- [`states.ts`](states.ts): `DAY`, `GOLDEN`, `DUSK`, `NIGHT`, and the colours of the northern lights. Take one, change it with `{ ...DAY, … }`, or blend.
- [`recipe.ts`](recipe.ts): `fromRecipe` makes a state of a light recipe in lux and cd/m², such as those of the Arctic Factory after its `normalizeLighting`. The engine does not import the factory; a game hands the recipe over.
- [`light.ts`](light.ts): `useLight` turns a state on, and `NOW` has its values for materials. `DAYLIGHT` is for colours that were chosen by day. The code is in [`tsl/light-now.ts`](../tsl/light-now.ts), below the scenes, because ice, land and effects read it too.
- [`sky.ts`](sky.ts), [`aurora.ts`](aurora.ts): the sky with clouds, stars and northern lights. It works out the light on its clouds in each picture, so the sun may move.
- [`closing.ts`](closing.ts): cloud that closes in over it with the weather. `skyBehind` is that same sky as a colour, for mountains to fade into: with an even grey they would stand in a storm sky as pale shapes. The games on foot take it as `airBehind` from `client/weather.ts`.
- [`around.ts`](around.ts): the light of the sky on everything, taken anew when the time of day has changed enough to show.

```ts
useLight(under(blend(DAY, NIGHT, k), stormy(storm)));  // before anything is drawn
around.follow(blend(DAY, NIGHT, k));
```

**Which one was chosen.** The sky of Ice Race, as it already served three games and has the finest clouds. Its aurora has depth; the one of Arctic Leap is a flat pattern. The storm comes from the games on foot. A sun that stands close to the next one moves there; one that is far away, such as the moon, fades out before the other comes up.

**When a match changes its light** is for the rules of the game. A world that can get dark says so when it makes its sky (`night`), because stars and dusk cost something in its program.

**On WebGL 2** everything here is the same, with more steps through the northern lights.

**Still to do:** `NOW` is a global, so one world is drawn at a time, and `drift` in [`tsl/cloud-shadows.ts`](../tsl/cloud-shadows.ts) is one too. The materials that read them are in `ice/`, `land/`, `effects/`, `picture/` and in the games.

## PRG-07 — atmospheric optics (DEV)

The shared [haze functions](../tsl/haze.ts) integrate exponential height-dependent density along the real view segment, including rays that cross the sea-level datum and horizontal rays. Existing haze callers retain their authored visibility and readability settings. Normalized Rayleigh and Henyey–Greenstein phase functions are reusable primitives for future physically inspired sky, mist and volumetric light passes; the calibrated sky colour ramp is unchanged. The shader comparison harness exercises these on native WebGPU and WebGL 2 against numerical references.

Next: integrate physical phase terms into a matched-view sky candidate, derive cloud density and shadow visibility from one advected world-space field, then add a depth-aware native volumetric pass using the shared GPU infrastructure. Coordinate indirect light with PRG-03, shadow visibility with PRG-04, weather inputs with PRG-10 and history rejection with PRG-13. Keep the existing playable analytic haze on WebGL 2; no parallel game-specific sky. Froxels, multi-scattering, temporal reconstruction and photographic qualification are not delivered by this change.

### PRG-07.02 — calibrated sky scattering

The shared horizon/haze function now uses a peak-calibrated Henyey–Greenstein forward lobe (g=0.35) instead of a fourth-power cosine. The sky's wide shine uses a narrower aerosol lobe (g=0.65) and a small elevation-dependent Rayleigh term. Both use the existing light-state colours; the zenith/horizon anchors, sunward peak, exposure and weather parameters remain authored, and both the visible sky and its environment-map capture use the same code. The closing storm ceiling, glare disc, stars and aurora are unchanged. This analytic approximation does not claim spectral accuracy, actual aerosol measurements or volumetric light transport. The dual-backend shader harness includes both new functions. Matched game captures and physical GPU timings are still needed before photographic conclusions.

### PRG-07.03 — world-space volumetric cloud candidate

[`volume-cloud.ts`](volume-cloud.ts) extends the bounded midpoint approach of AR-07.3 with a finite 650–1600 m cloud layer, world-space procedural density, explicit wind displacement, 12 midpoint view samples, Beer–Lambert front-to-back compositing, a local light-occlusion approximation and peak-calibrated aerosol scattering. The shared sky exposes `volumetricClouds: true` for actual WebGPU; the current projected sky remains the default and the WebGL 2 fallback. No new GPU resources are allocated by the candidate. Existing game-specific AR-07.3 overcast slab and the shared projected cloud map are not removed until the candidate is qualified. The existing storm ceiling, gameplay cloud shadows and environment-map update cadence are unchanged; the volume is not yet a coherent replacement for those. `SkyAround` can opt in using the same flag, but it captures at its own fixed origin/time and does not yet track the visible camera's advection. No temporal history, froxels or full light-ray integration is claimed.
