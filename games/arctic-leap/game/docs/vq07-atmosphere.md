# VQ-07 — atmospheric visibility and temporal stability

Initial increment; baseline `35b701920f5762c6fb9c1f215a28607570a12af1`. This is a game-code change only, not artistic acceptance or full weather qualification.

## Findings and scope

- The legacy shared broad cloud layer previously returned radiance only. The display dome then added the direct solar/lunar disc above the cirrus, with no cloud attenuation. Stars and aurora were only attenuated by the high layer.
- Both legacy cloud layers now compose in linear radiance and expose multiplicative transmission for the celestial sources. The existing one-argument shared sky function remains available to ocean consumers.
- Aurora integration jitter now uses a bounded smooth direction-space offset, rather than a per-screen-pixel hash that changes relative to the sky on camera motion. The existing game-time motion and quality step counts are unchanged.
- The node sky now respects the profile-specific disc edges and night lower-hemisphere fill. This is not a port of stars, moon texture or aurora to TSL.
- No changes to simulation, random streams, assets, quality presets, scene lifecycle, water reflection passes or local particles.

## Evidence and costs

The existing daylight and three-quality night browser cases provide actual-game screenshots and shader-error checks. Added unit tests inspect the legacy material graph source and public interface; they do not prove GPU compilation or image quality. Compare exact-head captures against the pinned baseline using equivalent seed, camera, viewport, light, quality and backend. Record actual renderer, tick, frame-time distribution and available GPU timing; distinguish unavailable metrics from zero cost.

No measured rendering costs or screenshots have been obtained at submission. Static work estimate: no new pass, textures, geometry, cloud octaves or aurora steps; the night dome replaces a screen hash with a smooth 2D value-noise lookup. Cloud transmission adds scalar operations. GPU cost and perceptual improvement remain unverified.

## Remaining VQ-07 qualification

Coordinate with GPU-06 / VQ-03 on the shared node atmospheric graph and profiles, GPU-04 / VQ-04 on reflected radiance, and VQ-09 on local snow effects. Implement and qualify actual node-rendered polar night, overcast, twilight, moonlight, wind-driven cloud movement and storm/whiteout presets, continuous weather transitions and visibility limits. The present selectable light inventory remains daylight and aurora. Capture complete matched scenes and physical-device costs before claiming acceptance.

## Merge reconciliation

Main `5c35261cc93bb900ffa9e24e879b1918fd985c11` already implements profile-specific disc edges and lower-hemisphere fill through `lightDiscEdges` and `lowerSkyRadiance`. Retain that implementation and its shared helpers unchanged; the legacy sky changes and their tests remain in this PR.
