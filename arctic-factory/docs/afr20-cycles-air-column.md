# AFR-20 — Iteration 4: Cycles air-column arithmetic

DEV, 2 January 2027. Parent `f423d202ef4f69c191635a3de126f12219506f98`. [AFR-20 overview](afr20-atmosphere.md). [Engine model](../../arctic-engine/tsl/haze.ts).

The existing Cycles surface-haze approximation samples half the surface height, effectively assuming an observer at sea level. The engine instead integrates exponential density over the real vertical interval, with constant density below sea level. Elevated and descending viewing rays need that same integral.

This increment implements the engine's arithmetic using a small operation callback compatible with the existing Blender Nodes.math helper; the very same expression can be evaluated numerically without bpy. It keeps both endpoint orders equivalent and uses the engine's shallow-segment and zero-rise handling. Inputs use metres and a positive scale height. The helper reconstructs a ray origin height from the hit height, world-space Incoming Z and Ray Length. See Blender's [Geometry](https://docs.blender.org/manual/en/latest/render/shader_nodes/input/geometry.html) and [Light Path](https://docs.blender.org/manual/en/latest/render/shader_nodes/input/light_path.html) definitions.

## Coordination and integration

PR [#1418](https://github.com/wvsever/IceCrisis/pull/1418) is open and changes the exact same Cycles surface-shader function to restrict synthetic haze to camera rays. PR [#1411](https://github.com/wvsever/IceCrisis/pull/1411) is also still open in the connector snapshot and modifies the overview document. This PR therefore adds only the reusable arithmetic, its regression tests and this companion note. No existing rendering behavior changes yet. After #1418 merges, integrate into the existing set_air implementation without discarding its camera-ray guard:

```python
from .air_column import ray_air_between
incoming = n.new("ShaderNodeNewGeometry", output="Incoming")
incoming_up = n.new("ShaderNodeSeparateXYZ", (incoming,), output=2)
density = ray_air_between(n.math, n.height(), incoming_up, length, light.haze_height)
```

Keep the existing Beer–Lambert mix, tint and camera-ray restriction. The Cycles scalar extinction and surface compositing will still differ from the viewer's RGB extinction and true participating media. Do not treat arithmetic parity as rendered parity or extend synthetic emission to indirect rays.

## Evidence

Executed `python -m unittest discover -s af_producer/tests -v` in an isolated local copy of the new helper and test. All three tests passed, including 35 interval/scale combinations checked against independent 20,000-sample midpoint integration, reversal symmetry, bounds, horizontal and below-datum rays, four reconstructed endpoint cases and a zero-length case. This exercises the arithmetic, not Blender's shader socket behavior or rendering.

Blender is absent from the current container. After wiring the helper, run the existing graph regression and generate original matched Cycles CPU/WebGPU views for fjord-waterline, fjord-overview and fjord-ridge, including the fog profiles once #1411 merges. Inspect originals and verify evidence receipts before claiming an improvement. The earlier REF requests were rejected by the daily quota. No additional capture was requested and no AI-generated evidence was used.

## Iteration 5 — wire the integral into Cycles

Parent `4deb449994f4d3f715d66287bf0fc7ace86f40b0`. PRs #1411, #1418 and #1429 are confirmed merged. The Factory Cycles `set_air` path now uses `ray_air_between` for actual segment density and reuses the Incoming socket for the existing directional tint. The clamped Beer–Lambert mix and AFR-23 camera-ray guard remain intact: no synthetic haze added to indirect illumination. Existing sky, lighting, weather, materials and gameplay contracts are unchanged. This is still a surface-tint approximation, not volumetric transport; the scalar Cycles extinction is intentionally not claimed identical to the WebGPU RGB extinction.

The existing Blender graph regression now walks upstream from the distance-share node to confirm it uses the position, world-space Incoming Z and Ray Length in the reconstruction, as well as the integration's conditional branch. It retains the camera-ray, clamp and unchanged-shader assertions. Checked open PRs #1442 and #1443: both touch unrelated material functions in the same source file, not set_air. No modifications to those functions.

Re-executed the three air-column arithmetic tests locally from isolated copies whose Git blob hashes match main: 3 passed. Blender/bpy is unavailable, so the changed Blender graph regression, actual shader execution and original matched images are unverified. No new REF requests after the previously observed daily limit. For visual review use fixed fjord-waterline, fjord-overview and fjord-ridge cameras with the existing neutral-overcast and fog profiles; hold camera, exposure, scene and profile fixed across renderer revisions. Do not equate the numerical test result with visual acceptance.
