# GPU-06 — WebGPU daylight integration increment

Base: `bcffafea96481e01bfdcc316bcba308ea4f35a95`. See [rendering strategy](../../docs/rendering-strategy.md) and [VP-08 daylight](vp08-daylight.md). Game-only, no asset changes.

## Shared contract

The existing `LightProfile` remains the single source of linear sun, sky, haze and exposure inputs. `rendering/webgpu-lighting.ts` provides the node dome, bounded broad cloud/cirrus approximation, directional light setup, PMREM ownership, node haze factor and built-in AgX response. The ocean can consume the same directional radiance graph with a normalized world-space ray and omit the solar disc if it separately models direct sunlight. The environment bake omits the disc to avoid direct sun double-counting; it remains linear, without display tone mapping. The procedural clouds are an approximation, not volumetric scattering or an exact port of the legacy GLSL noise.

GPU-01 owns renderer lifecycle and scene wiring: after initialization use the film helper, set scene.environment to the returned texture, add the sun and its target, and follow the camera with the dome. Update sun position from the shared profile direction and preserve the existing shadow target policy. Dispose the sky geometry/material, shadow and PMREM target once; do not dispose the renderer from this module. GPU-02 owns shared node conventions. GPU-03/04/05 own material integration. Haze factor is a reusable contract, not a global fog override. No renderer switching, gameplay, legacy shader or asset changes here.

AgX does not reproduce the legacy modified AgX curve; exposure and contrast must be reviewed together. No new postprocessing pass, screen-space AO or GI is enabled. Keep the existing gameplay contact shading and cues until their respective node migrations qualify.

## Qualification

The new unit tests verify graph construction, render-state and directional-light parameters, not shader compilation. Existing VP-08 browser replay remains the legacy baseline. After GPU-01 wiring, compare exact builds using seed 42, medium quality, same viewport, initial aim, and recorded tick, then repeat low/high and approach/jump/swim/climb. Capture sky, sunward/anti-sunward reflections, bear shadow, visible landing cues and horizon seam. Record actual backend, per-pass draws/triangles, frame distributions and available GPU timings; explicitly distinguish software and physical-device evidence. Check PMREM creation and disposal on restart and unsupported device paths. No hardware targets or visual acceptance are asserted. Actual WebGPU browser compilation, physical-device capture and comparative metrics remain open. Golden hour, polar night, storm, AO and postprocessing are follow-ups after daylight qualification.
